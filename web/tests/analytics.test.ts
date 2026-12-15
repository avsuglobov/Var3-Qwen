import { describe, expect, it } from "vitest";
import { SEED_DATA } from "@/lib/mock-data/seed";
import { analyticsKpis, dialogReview, reviewIsOk } from "@/lib/selectors/analytics";
import type { Conversation, Lead } from "@/lib/schemas";

/* KPI «Аналитики» — этап 33: разбор по реальным диалогам хранилища, детерминированные
   правила скрипта (1: нет ответа на последнее сообщение клиента; 2: нет встречного вопроса
   на вопрос клиента; 3: клиент написал 2+ сообщения подряд). «Эскалаций к человеку» —
   лиды с «Эскалация» в заметке (единое правило с «КРИТИЧНО» на канбане CRM). */

const msg = (from: Conversation["messages"][number]["from"], text: string) => ({ from, text, time: "12:00" });
const conv = (id: string, messages: ReturnType<typeof msg>[], mode: Conversation["mode"] = "ai"): Conversation => ({
  id,
  contactName: `Клиент ${id}`,
  channel: "site",
  agentId: "ag-sales",
  mode,
  unread: 0,
  lastPreview: messages.at(-1)?.text.slice(0, 40) ?? "",
  lastTime: "12:00",
  messages,
  context: { who: "Кто", channel: "Сайт", history: "История", nextStep: "Шаг", files: 0 }
});

describe("этап 33: разбор реальных диалогов (dialogReview)", () => {
  it("правило 1: последнее сообщение от клиента — «Нет ответа на последнее сообщение клиента»", () => {
    const rows = dialogReview([conv("cv-x", [msg("client", "Здравствуйте?"), msg("ai", "Ответ"), msg("client", "Ещё вопрос — есть детали?")])]);
    expect(rows[0].violations).toContain("Нет ответа на последнее сообщение клиента");
    expect(reviewIsOk(rows[0])).toBe(false);
  });

  it("правило 2: клиент спросил («?»), сотрудник не спросил ни разу — нарушение; встречный вопрос снимает его", () => {
    const bad = dialogReview([conv("cv-y", [msg("client", "Есть скидка?"), msg("ai", "Отправил условия.")])]);
    expect(bad[0].violations).toContain("Нет встречного вопроса на вопрос клиента");
    const good = dialogReview([conv("cv-z", [msg("client", "Есть скидка?"), msg("ai", "Уточните, для скольких пользователей?")])]);
    expect(good[0].violations).not.toContain("Нет встречного вопроса на вопрос клиента");
  });

  it("правило 3: два сообщения клиента подряд без ответа — нарушение (один раз на диалог)", () => {
    const rows = dialogReview([conv("cv-w", [msg("client", "Первое"), msg("client", "Второе"), msg("human", "Ответил")])]);
    expect(rows[0].violations.filter((v) => v.includes("2+ сообщения подряд")).length).toBe(1);
    expect(reviewIsOk(rows[0])).toBe(false);
  });

  it("исходящий диалог (клиент не писал) и диалог с ответом на вопрос — без нарушений", () => {
    const rows = dialogReview([
      conv("cv-out", [msg("ai", "Высылаем КП")], "reading"),
      conv("cv-ok", [msg("client", "Есть тарифы для 8?"), msg("ai", "Да, уточните приоритет: цена или функциональность?"), msg("client", "Функциональность."), msg("ai", "Отправил каталог.")])
    ]);
    expect(rows[0].violations).toEqual([]);
    expect(rows[1].violations).toEqual([]);
    expect(reviewIsOk(rows[1])).toBe(true);
  });

  it("строка хранит id, контакт и режим; пустой список сообщений — без нарушений", () => {
    const rows = dialogReview([conv("cv-m", [], "human")]);
    expect(rows[0]).toMatchObject({ id: "cv-m", contact: "Клиент cv-m", mode: "human", violations: [] });
  });

  it("демо-сид: три диалога в рамках скрипта — качество 100%, нарушений 0", () => {
    const rows = dialogReview(SEED_DATA.CONVERSATIONS);
    expect(rows.map((r) => r.id)).toEqual(["cv-1", "cv-2", "cv-3"]);
    expect(rows.every(reviewIsOk)).toBe(true);
    expect(analyticsKpis(rows, SEED_DATA.LEADS)).toMatchObject({ quality: "100%", violations: 0, escalations: 1 });
  });

  it("исходный порядок диалогов сохраняется, вход не мутируется", () => {
    const convs = SEED_DATA.CONVERSATIONS;
    const before = JSON.stringify(convs);
    dialogReview(convs);
    expect(JSON.stringify(convs)).toBe(before);
  });
});

describe("пересчёт KPI аналитики (этапы 7 и 33)", () => {
  const leads: Lead[] = [
    { id: "LD-1", name: "А", channel: "site", stageId: "st-1", funnelId: "fn-sales", agentId: "ag-sales", value: null, note: "Эскалация", events: [] },
    { id: "LD-2", name: "Б", channel: "site", stageId: "st-1", funnelId: "fn-sales", agentId: "ag-sales", value: null, note: "Эскалация в ночную смену", events: [] },
    { id: "LD-3", name: "В", channel: "site", stageId: "st-1", funnelId: "fn-sales", agentId: "ag-sales", value: null, note: null, events: [] }
  ];

  it("качество и нарушения считаются по диалогам разбора: 2 нарушивших из 4 → 50%", () => {
    const review = dialogReview([
      conv("cv-a", [msg("client", "Вопрос?"), msg("ai", "Встречный вопрос?"), msg("client", "Ответ."), msg("ai", "Итог.")]),
      conv("cv-b", [msg("client", "Вопрос?"), msg("ai", "Ответ без вопроса.")]),
      conv("cv-c", [msg("ai", "Исходящее")], "reading"),
      conv("cv-d", [msg("client", "Не отвечено?")])
    ]);
    const k = analyticsKpis(review, []);
    expect(k.quality).toBe("50%");
    expect(k.violations).toBe(2); // cv-b (нет встречного вопроса) и cv-d (нет ответа)
  });

  it("эскалации: лиды с «Эскалация» в заметке (то же правило, что isCritical)", () => {
    expect(analyticsKpis([], leads).escalations).toBe(2);
  });

  it("без диалогов качество — «—», нарушений 0", () => {
    const k = analyticsKpis([], SEED_DATA.LEADS);
    expect(k.quality).toBe("—");
    expect(k.violations).toBe(0);
    expect(k.escalations).toBe(1);
  });
});
