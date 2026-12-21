import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { KpiCard } from "@/components/overview/kpi-card";
import { workspaceSwitchErrorMessage } from "@/components/layout/workspace-switcher";
import { SEED_DATA } from "@/lib/mock-data/seed";
import { compareNewestFirst, computeKpis, funnelIsFlat, onboardingProgress, recentJournal } from "@/lib/selectors/overview";

describe("KPI обзора", () => {
  const k = computeKpis(SEED_DATA.LEADS, SEED_DATA.DOCUMENTS, SEED_DATA.CONVERSATIONS);
  it("значения на демо-данных совпадают с прототипом", () => {
    expect(k).toEqual({ leads: 6, documents: 2, aiMessages: 4, managerConversations: 1, escalated: 1 });
  });
  it("считает только диалоги в режиме менеджера, а не текстовые события лидов", () => {
    const leads = structuredClone(SEED_DATA.LEADS);
    leads[0]!.events.push({ t: "10:00", ts: 1, actor: "human", text: "Передано менеджеру на закрытие" });
    const conversations = structuredClone(SEED_DATA.CONVERSATIONS);
    conversations[2]!.mode = "reading";
    expect(computeKpis(leads, [], conversations).managerConversations).toBe(1);

    conversations[0]!.mode = "human";
    expect(computeKpis([], [], conversations).managerConversations).toBe(2);

    conversations[1]!.mode = "reading";
    expect(computeKpis([], [], conversations).managerConversations).toBe(1);
  });

  it("нулевой KPI отображается как 0, а null — как отсутствие данных", () => {
    const zero = renderToStaticMarkup(KpiCard({ label: "Лиды", value: 0, hint: "В базе", emptyHint: "Нет данных" }));
    expect(zero).toContain(">0</div>");
    expect(zero).not.toContain("нет данных");
    const missing = renderToStaticMarkup(KpiCard({ label: "Лиды", value: null, hint: "В базе", emptyHint: "Нет данных" }));
    expect(missing).toContain(">—</div>");
    expect(missing).toContain("нет данных");
  });
  it("пустые данные → нули (интерфейс покажет «—»)", () => {
    expect(computeKpis([], [], [])).toEqual({ leads: 0, documents: 0, aiMessages: 0, managerConversations: 0, escalated: 0 });
  });
});

describe("переключение workspace", () => {
  it("показывает сообщение сервера и безопасный fallback при ошибке", () => {
    expect(workspaceSwitchErrorMessage("Нет доступа")).toBe("Нет доступа");
    expect(workspaceSwitchErrorMessage("  ")).toBe("Не удалось переключить компанию. Попробуйте ещё раз.");
  });
});

describe("журнал смены", () => {
  it("демо-события отсортированы по времени, новые события (ts) всегда выше", () => {
    const rows = recentJournal(SEED_DATA.LEADS, 8);
    expect(rows).toHaveLength(8);
    expect(rows[0]).toMatchObject({ t: "13:02", actor: "ai" });
    const times = rows.map((r) => r.t);
    expect([...times].sort().reverse()).toEqual(times);
    const leads = structuredClone(SEED_DATA.LEADS);
    leads[3]!.events.push({ t: "07:35", ts: Date.now(), actor: "human", text: "Лид создан вручную" });
    expect(recentJournal(leads, 8)[0]?.text).toBe("Лид создан вручную");
  });
  it("лимит и равные времена не переставляют порядок", () => {
    expect(recentJournal(SEED_DATA.LEADS, 3)).toHaveLength(3);
    const a = { t: "10:00", actor: "ai" as const, text: "a" };
    const b = { t: "10:00", actor: "ai" as const, text: "b" };
    expect(compareNewestFirst(a, b)).toBe(0);
  });
});

describe("прогресс онбординга", () => {
  it("4 из 7 → 57%; пусто → 0%", () => {
    expect(onboardingProgress(SEED_DATA.ONBOARDING)).toEqual({ done: 4, total: 7, percent: 57 });
    expect(onboardingProgress([])).toEqual({ done: 0, total: 0, percent: 0 });
  });
});

describe("воронка: плоский список (этап 10, A4.5)", () => {
  const row = (id: string, count: number) => ({ id, name: id, count });
  it("≤ 4 стадий со значениями, близкими к равным (разброс ≤ 1) — список без полос", () => {
    expect(funnelIsFlat([row("a", 2), row("b", 2), row("c", 1), row("d", 1)])).toBe(true);
    expect(funnelIsFlat([row("a", 1), row("b", 1), row("c", 1), row("d", 1)])).toBe(true);
  });
  it("заметная разница значений — полосы остаются", () => {
    expect(funnelIsFlat([row("a", 4), row("b", 1)])).toBe(false);
    expect(funnelIsFlat([row("a", 9), row("b", 9), row("c", 9)])).toBe(false); // значения больше 4
  });
  it("пустая воронка и больше 4 стадий — не плоский режим", () => {
    expect(funnelIsFlat([])).toBe(false);
    const five = ["a", "b", "c", "d", "e"].map((id) => row(id, 1));
    expect(funnelIsFlat(five)).toBe(false);
  });
});
