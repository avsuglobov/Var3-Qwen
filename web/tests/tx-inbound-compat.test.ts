import { describe, expect, it } from "vitest";
import {
  mapTcInboundStatusToLegacy,
  mapTcTelegramChatType
} from "@/lib/server/tx/read-inbound";

describe("TC inbound compatibility mappings", () => {
  it.each([
    ["new", "Новое"],
    ["in_progress", "В работе"],
    ["processed", "Обработано"]
  ] as const)("maps the explicit TC status %s", (source, expected) => {
    expect(mapTcInboundStatusToLegacy(source)).toBe(expected);
  });

  it("rejects unknown status values instead of silently treating them as new", () => {
    expect(() => mapTcInboundStatusToLegacy("queued")).toThrow(/Unsupported TC inbound status/);
  });

  it.each(["private", "group", "supergroup", "channel"] as const)(
    "preserves Telegram chat type %s", (chatType) => {
      expect(mapTcTelegramChatType(chatType)).toBe(chatType);
    }
  );

  it("keeps historical missing Telegram chat type explicitly unknown", () => {
    expect(mapTcTelegramChatType(null)).toBeNull();
    expect(mapTcTelegramChatType(undefined)).toBeNull();
  });

  it("rejects malformed Telegram chat type values", () => {
    expect(() => mapTcTelegramChatType("forum")).toThrow(/Unsupported TC Telegram chat type/);
  });
});
