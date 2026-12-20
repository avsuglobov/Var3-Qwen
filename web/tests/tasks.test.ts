import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TaskList } from "@/components/tasks/task-list";
import { SEED_DATA } from "@/lib/mock-data/seed";
import {
  ASSIGNEES,
  buildTask,
  filterTasks,
  isOverdue,
  nextTaskId,
  PRIORITY_META,
  taskEmptyState,
  taskStats,
  tasksByPriority,
  todayISO,
  type NewTaskInput
} from "@/lib/selectors/tasks";

/* Селекторы раздела «Задачи»: фильтры, KPI, просрочка, доска по приоритетам, создание. */

const tasks = SEED_DATA.TASKS;

describe("селекторы «Задачи»: фильтры и KPI", () => {
  it("filterTasks: all — все 6, active — 5, done — только TK-5", () => {
    expect(filterTasks(tasks, "all").length).toBe(6);
    expect(filterTasks(tasks, "active").every((t) => !t.done)).toBe(true);
    expect(filterTasks(tasks, "active").length).toBe(5);
    expect(filterTasks(tasks, "done").map((t) => t.id)).toEqual(["TK-5"]);
  });
  it("taskStats: Всего 6, Активные 5, Выполнено 1; просрочка строго раньше сегодня (даты сида относительные, блок 4)", () => {
    const today = todayISO();
    const far = todayISO(new Date(Date.now() + 30 * 86_400_000));
    expect(taskStats(tasks, today)).toEqual({ total: 6, active: 5, done: 1, overdue: 1 });
    expect(taskStats(tasks, far).overdue).toBe(5);
  });
  it("isOverdue: выполненная задача не просрочена, срок сегодня и «без срока» — нет", () => {
    const today = todayISO();
    const yesterday = todayISO(new Date(Date.now() - 86_400_000));
    expect(isOverdue({ ...tasks[0], done: false, due: yesterday }, today)).toBe(true);
    expect(isOverdue({ ...tasks[0], done: true, due: yesterday }, today)).toBe(false);
    expect(isOverdue({ ...tasks[0], done: false, due: today }, today)).toBe(false);
    expect(isOverdue({ ...tasks[0], done: false, due: "" }, today)).toBe(false);
  });
  it("todayISO: локальная дата YYYY-MM-DD", () => {
    expect(todayISO(new Date(2026, 10, 24))).toBe("2026-11-24");
    expect(todayISO(new Date(2026, 0, 5))).toBe("2026-01-05");
  });
});

describe("селекторы «Задачи»: доска и создание", () => {
  it("tasksByPriority: колонки доски high/med/low", () => {
    expect(tasksByPriority(tasks, "high").map((t) => t.id)).toEqual(["TK-1", "TK-2"]);
    expect(tasksByPriority(tasks, "med").length).toBe(2);
    expect(tasksByPriority(tasks, "low").length).toBe(2);
  });
  it("PRIORITIES: порядок колонок и подписи, метки без «ИИ-»", () => {
    expect(PRIORITY_META.high.label).toBe("Высокий");
    expect(ASSIGNEES).toContain("AI-Продажи");
    expect(ASSIGNEES.every((a) => !a.includes("ИИ-"))).toBe(true);
  });
  it("nextTaskId: max числовой части + 1 (сид до TK-6 → TK-7)", () => {
    expect(nextTaskId(tasks)).toBe("TK-7");
    expect(nextTaskId([])).toBe("TK-1");
  });
  it("buildTask: TK-7, не выполнена, «Новая задача»-поля по умолчанию, название обрезается", () => {
    const input: NewTaskInput = { title: "  Отправить КП  ", priority: "med", due: "2026-11-25", assignee: "Менеджер", tag: "Документы" };
    const t = buildTask(input, tasks);
    expect(t.id).toBe("TK-7");
    expect(t.title).toBe("Отправить КП");
    expect(t.done).toBe(false);
    expect(t.due).toBe("2026-11-25");
    expect(buildTask({ ...input, title: "x", due: "", assignee: "", tag: "" }, tasks)).toMatchObject({ due: "", assignee: "Менеджер", tag: "CRM" });
  });
});

describe("пустые состояния задач", () => {
  const renderEmpty = (totalCount: number, filter: "all" | "active" | "done", readOnly = false) => renderToStaticMarkup(createElement(TaskList, {
    tasks: [], totalCount, filter, today: "2026-12-20", onToggle: () => undefined, onDelete: () => undefined, readOnly
  }));

  it("предлагает создать задачу только когда весь список действительно пуст и пользователь может писать", () => {
    const html = renderEmpty(0, "all");
    expect(html).toContain("Задач пока нет");
    expect(html).toContain("Создайте первую задачу");
  });

  it("не предлагает создавать задачу, если активный фильтр просто не нашёл совпадений", () => {
    const html = renderEmpty(3, "done");
    expect(html).toContain("Нет задач по выбранному фильтру");
    expect(html).toContain("Выполненных задач пока нет");
    expect(html).not.toContain("Создайте первую задачу");
  });

  it("не предлагает недоступное создание задачи наблюдателю", () => {
    const html = renderEmpty(0, "all", true);
    expect(html).toContain("Задач пока нет");
    expect(html).toContain("администратор или менеджер добавит первую задачу");
    expect(html).not.toContain("Создайте первую задачу");
  });

  it("для доски и списка используется единый текст пустого состояния", () => {
    expect(taskEmptyState(0, "all", true)).toEqual({
      title: "Задач пока нет",
      hint: "Задачи появятся здесь, когда администратор или менеджер добавит первую задачу."
    });
    expect(taskEmptyState(2, "active", false).hint).toContain("Все задачи выполнены");
  });
});
