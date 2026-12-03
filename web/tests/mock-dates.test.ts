import { describe, expect, it } from "vitest";
import { SEED_DATA } from "@/lib/mock-data/seed";
import { isOverdue, todayISO } from "@/lib/selectors/tasks";

/* Блок 4: даты демо-снимка относительные (relDays в lib/mock-data/seed.ts) — проверяем,
   что при любой дате запуска все даты «свежие» (−3…+7 дней от сегодня), а просроченных
   задач («Просрочено») не больше двух. Конкретные числа не проверяем. */

/** Локальная дата YYYY-MM-DD со смещением в днях (зеркало relDays из сида). */
function dayOffset(days: number): string {
  return todayISO(new Date(Date.now() + days * 86_400_000));
}

describe("демо-снимок: относительные даты (блок 4)", () => {
  const min = dayOffset(-3);
  const max = dayOffset(7);

  it("due задач в диапазоне −3…+7 дней от сегодня", () => {
    expect(SEED_DATA.TASKS.length).toBeGreaterThan(0);
    for (const t of SEED_DATA.TASKS) {
      expect(t.due).toBeTruthy();
      expect(t.due! >= min && t.due! <= max).toBe(true);
    }
  });

  it("даты событий календаря в диапазоне −3…+7 дней от сегодня", () => {
    expect(SEED_DATA.CALENDAR_EVENTS.length).toBeGreaterThan(0);
    for (const e of SEED_DATA.CALENDAR_EVENTS) {
      expect(e.date!).toBeTruthy();
      expect(e.date! >= min && e.date! <= max).toBe(true);
    }
  });

  it("просроченных задач («Просрочено») не больше двух", () => {
    const today = todayISO();
    const overdue = SEED_DATA.TASKS.filter((t) => isOverdue(t, today));
    expect(overdue.length).toBeGreaterThanOrEqual(1);
    expect(overdue.length).toBeLessThanOrEqual(2);
  });

  it("в прошлом только задачи со сроком −1…−3 дня, остальные — сегодня или позже", () => {
    const today = todayISO();
    for (const t of SEED_DATA.TASKS) {
      if (t.due! < today) expect(t.due! >= dayOffset(-3)).toBe(true);
      else expect(t.due! <= dayOffset(7)).toBe(true);
    }
  });
});
