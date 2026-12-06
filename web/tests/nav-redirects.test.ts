import { describe, expect, it } from "vitest";
import { LEGACY_PATH_REDIRECTS, LEGACY_SETTINGS_TABS, legacyRedirect } from "@/lib/nav-redirects";

/**
 * Маппинг «старый адрес → новый адрес» — чистая функция поверх таблиц редиректов.
 * Блок 3.1 (старые адреса интеграций) + «Тёплая редакция» (бывшие пункты меню стали
 * вкладками: /leads, /docs → вкладки CRM; /team → вкладка AI-сотрудников; /calendar →
 * вкладка Задач). ID роутов не меняются (deep-link, e2e); таблица — единственное место
 * знания о старых адресах.
 */
describe("legacyRedirect: старые адреса → новые вкладки", () => {
  it("таблицы путей и вкладок непусты; цели — валидные адреса вкладок", () => {
    expect(LEGACY_PATH_REDIRECTS.length).toBeGreaterThanOrEqual(6);
    expect(LEGACY_SETTINGS_TABS.length).toBeGreaterThan(0);
    for (const r of LEGACY_SETTINGS_TABS) expect(r.to).toBe("/integrations");
    // каждая цель — адрес с ?tab= внутри существующего раздела либо /integrations
    const validTargets = new Set(["/integrations", "/crm?tab=leads", "/crm?tab=docs", "/agents?tab=team", "/tasks?tab=calendar"]);
    for (const r of LEGACY_PATH_REDIRECTS) expect(validTargets.has(r.to), r.from).toBe(true);
  });

  it("старый путь /settings/integrations редиректит (в т.ч. со слэшем)", () => {
    expect(legacyRedirect("/settings/integrations")).toBe("/integrations");
    expect(legacyRedirect("/settings/integrations/")).toBe("/integrations");
    expect(legacyRedirect("/settings/connections")).toBe("/integrations");
  });

  it("«Тёплая редакция»: бывшие пункты меню → вкладки разделов", () => {
    expect(legacyRedirect("/leads")).toBe("/crm?tab=leads");
    expect(legacyRedirect("/leads/")).toBe("/crm?tab=leads");
    expect(legacyRedirect("/docs")).toBe("/crm?tab=docs");
    expect(legacyRedirect("/team")).toBe("/agents?tab=team");
    expect(legacyRedirect("/calendar")).toBe("/tasks?tab=calendar");
  });

  it("старый ?tab=integrations у /settings редиректит, прочие tab — нет", () => {
    expect(legacyRedirect("/settings", "integrations")).toBe("/integrations");
    expect(legacyRedirect("/settings/", "integrations")).toBe("/integrations");
    expect(legacyRedirect("/settings", "mail")).toBeNull();
    expect(legacyRedirect("/settings", undefined)).toBeNull();
    expect(legacyRedirect("/settings", "")).toBeNull();
  });

  it("актуальные адреса не редиректят", () => {
    expect(legacyRedirect("/settings")).toBeNull();
    expect(legacyRedirect("/integrations")).toBeNull();
    expect(legacyRedirect("/integrations/")).toBeNull();
    expect(legacyRedirect("/")).toBeNull();
    expect(legacyRedirect("/settings/profile")).toBeNull();
    expect(legacyRedirect("/crm")).toBeNull();
    expect(legacyRedirect("/tasks")).toBeNull();
    expect(legacyRedirect("/agents")).toBeNull();
  });
});
