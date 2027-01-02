import { describe, expect, it } from "vitest";
import {
  parseTcLegacyConversationProjection,
  parseTcLegacyLeadProjection
} from "@/lib/server/tx/legacy-inbound-projection";

const leadDto = {
  id: "lead_1", name: "Customer", channel: "email",
  stageId: "stage_new", funnelId: "funnel_sales", agentId: "agent_sales",
  events: []
};
const conversationDto = {
  id: "conversation_1", contactName: "Customer", channel: "telegram",
  agentId: "agent_sales", mode: "human", status: "Новое",
  messages: [{ from: "client", text: "Hello" }],
  context: { who: "Customer", channel: "Telegram", history: "New inbound chat",
    nextStep: "Review request", files: 0 }
};

function envelope(dto: unknown) {
  return { legacyProjection: { version: 1, dto } };
}

describe("TC legacy Lead/Conversation projection contracts", () => {
  it("accepts a complete Lead DTO only when its required identifiers are sourced", () => {
    expect(parseTcLegacyLeadProjection(envelope(leadDto))).toMatchObject(leadDto);
  });

  it.each(["stageId", "funnelId", "agentId"] as const)(
    "rejects a Lead without required %s rather than fabricating it", (field) => {
      const incomplete = { ...leadDto };
      delete (incomplete as Record<string, unknown>)[field];
      expect(() => parseTcLegacyLeadProjection(envelope(incomplete))).toThrow(/canonical legacy Lead DTO/);
    }
  );

  it("rejects normalized Lead rows without a versioned projection", () => {
    expect(() => parseTcLegacyLeadProjection({ stage: "new", funnel_id: null, agent_id: null }))
      .toThrow(/no legacy projection metadata/);
  });

  it("accepts a complete Conversation projection with ordered messages and context", () => {
    expect(parseTcLegacyConversationProjection(envelope(conversationDto))).toMatchObject(conversationDto);
  });

  it.each(["agentId", "messages", "context"] as const)(
    "rejects a Conversation without required %s", (field) => {
      const incomplete = { ...conversationDto };
      delete (incomplete as Record<string, unknown>)[field];
      expect(() => parseTcLegacyConversationProjection(envelope(incomplete)))
        .toThrow(/canonical legacy Conversation DTO/);
    }
  );

  it("rejects a normalized Conversation row without fabricated context", () => {
    expect(() => parseTcLegacyConversationProjection({
      id: "conversation_1", contact_id: "contact_1", lead_id: null,
      channel: "telegram", mode: "human", status: "new", data: {}
    })).toThrow(/no legacy projection metadata/);
  });

  it("rejects unknown projection versions", () => {
    expect(() => parseTcLegacyLeadProjection({
      legacyProjection: { version: 2, dto: leadDto }
    })).toThrow(/Unsupported TC lead projection version/);
  });
});
