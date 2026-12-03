import { describe, expect, it } from "vitest";
import { LEGACY_PATH_REDIRECTS, LEGACY_SETTINGS_TABS, legacyRedirect } from "@/lib/nav-redirects";

/**
 * Блок 3.1: маппинг «старый адрес → новый адрес» — чистая функция поверх таблиц редиректов.
 * ID роутов не меняются (deep-link, e2e); таблица нужна только для исторических адресов.
 */
describe("legacyRedirect: старые адреса интеграций → /integrations", () => {
  it("таблицы непусты и все цели — /integrations", () => {
    expect(LEGACY_PATH_REDIRECTS.length).toBeGreaterThan(0);
    expect(LEGACY_SETTINGS_TABS.length).toBeGreaterThan(0);
    for (const r of [...LEGACY_PATH_REDIRECTS, ...LEGACY_SETTINGS_TABS]) expect(r.to).toBe("/integrations");
  });

  it("старый путь /settings/integrations редиректит (в т.ч. со слэшем)", () => {
    expect(legacyRedirect("/settings/integrations")).toBe("/integrations");
    expect(legacyRedirect("/settings/integrations/")).toBe("/integrations");
    expect(legacyRedirect("/settings/connections")).toBe("/integrations");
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
  });
});
