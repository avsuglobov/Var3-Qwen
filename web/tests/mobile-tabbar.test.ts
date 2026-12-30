import { describe, expect, it } from "vitest";
import { getMobileTabbarActiveId } from "@/lib/mobile-tabbar";

describe("mobile tabbar active route", () => {
  it.each([
    ["/overview", "overview"],
    ["/overview/recent", "overview"],
    ["/dialogs", "dialogs"],
    ["/dialogs/thread-1", "dialogs"],
    ["/crm", "crm"],
    ["/crm/lead/LD-1042", "crm"],
    ["/tasks", "tasks"],
    ["/tasks/calendar", "tasks"],
    ["/agents", "menu"],
    ["/agents/ag-rop", "menu"],
    ["/integrations", "menu"],
    ["/settings/profile", "menu"],
    ["/help", "menu"],
    ["/crmish", "menu"]
  ] as const)("maps %s to %s", (pathname, expected) => {
    expect(getMobileTabbarActiveId(pathname)).toBe(expected);
  });
});
