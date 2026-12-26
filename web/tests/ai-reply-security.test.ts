import { describe, expect, it } from "vitest";
import { isSaasAssistantReference } from "@/lib/server/ai/reply";

describe("SaaS assistant execution identity boundary", () => {
  it("classifies UUID-shaped assistant identifiers as SaaS references", () => {
    expect(isSaasAssistantReference("123e4567-e89b-42d3-a456-426614174000")).toBe(true);
    expect(isSaasAssistantReference("not-a-uuid")).toBe(false);
    expect(isSaasAssistantReference("ag-sales")).toBe(false);
  });
});
