import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_ROUTE, NAV_GROUPS, NAV_ITEMS, NAV_MAIN_GROUP_ID, NAV_MORE_GROUP_ID, findNavItem } from "@/lib/nav";
import { ROOT } from "./helpers";

/**
 * Навигация («Тёплая редакция»): 7 главных пунктов + группа «Ещё»; бывшие разделы стали
 * вкладками (маршруты /leads, /docs, /team, /calendar остались и редиректят), «Справка» —
 * в личном меню (маршрут /help остался).
 */
describe("навигация", () => {
  it("11 разделов (7 главных + 4 в «Ещё») с уникальными id и непустыми подписями", () => {
    expect(NAV_ITEMS).toHaveLength(11);
    expect(new Set(NAV_ITEMS.map((i) => i.id)).size).toBe(11);
    expect(NAV_GROUPS.map((g) => g.id)).toEqual(["main", "more"]);
    for (const g of NAV_GROUPS) expect(g.label.length).toBeGreaterThan(0);
    for (const i of NAV_ITEMS) {
      expect(i.label.length).toBeGreaterThan(0);
      expect(i.description.length).toBeGreaterThan(0);
      expect(i.stage).toBeGreaterThanOrEqual(2);
      expect(i.stage).toBeLessThanOrEqual(8);
    }
  });
  it("порядок и состав групп — по спецификации «Тёплой редакции»", () => {
    const main = NAV_GROUPS.find((g) => g.id === NAV_MAIN_GROUP_ID)!;
    expect(main.items.map((i) => i.id)).toEqual(["overview", "dialogs", "crm", "tasks", "agents", "storage", "analytics"]);
    const more = NAV_GROUPS.find((g) => g.id === NAV_MORE_GROUP_ID)!;
    expect(more.label).toBe("Ещё");
    expect(more.items.map((i) => i.id)).toEqual(["supply", "training", "integrations", "settings"]);
    // бывшие пункты меню больше не в навигации (они — вкладки или личное меню)
    const ids = NAV_ITEMS.map((i) => i.id);
    for (const gone of ["leads", "docs", "calendar", "team", "help"]) expect(ids).not.toContain(gone);
    // «Интеграции» переименованы, id не менялся
    expect(findNavItem("integrations")?.label).toBe("Каналы и интеграции");
  });
  it("у каждого раздела есть страница app/(app)/<id>/page.tsx", () => {
    for (const i of NAV_ITEMS) expect(fs.existsSync(path.join(ROOT, "app", "(app)", i.id, "page.tsx")), i.id).toBe(true);
  });
  it("маршруты бывших разделов и «Справки» не удалены (вкладки/редиректы)", () => {
    for (const id of ["leads", "docs", "team", "calendar", "help"]) {
      expect(fs.existsSync(path.join(ROOT, "app", "(app)", id, "page.tsx")), id).toBe(true);
    }
  });
  it("маршрут по умолчанию существует; findNavItem", () => {
    expect(findNavItem(DEFAULT_ROUTE)?.label).toBe("Обзор");
    expect(findNavItem("nope")).toBeUndefined();
  });
  it("«Справка» ушла в личное меню: маршрут /help жив, пункта в меню нет", () => {
    expect(findNavItem("help")).toBeUndefined();
    expect(fs.existsSync(path.join(ROOT, "app", "(app)", "help", "page.tsx"))).toBe(true);
  });
});
