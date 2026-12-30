import { describe, expect, it } from "vitest";
import { getSectionTabScrollDelta } from "@/lib/section-tabs";

describe("section tab active visibility", () => {
  it("scrolls only the tab container left when the active tab is clipped on the left", () => {
    expect(getSectionTabScrollDelta(100, 400, 80, 160)).toBe(-20);
  });

  it("scrolls only the tab container right when the active tab is clipped on the right", () => {
    expect(getSectionTabScrollDelta(100, 400, 340, 430)).toBe(30);
  });

  it("does not scroll when the active tab is already fully visible", () => {
    expect(getSectionTabScrollDelta(100, 400, 160, 280)).toBe(0);
  });
});
