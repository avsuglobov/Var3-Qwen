import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ executeCommand: vi.fn() }));
vi.mock("@/lib/server/tx/tm", () => ({ executeCommand: mocks.executeCommand }));

import { executeInboundTelegramCallbackCommand } from "@/lib/server/tx/commands/inbound";

const grant = {
  principalId:"33333333-3333-4333-8333-333333333333",
  tenantId:"11111111-1111-4111-8111-111111111111",
  workspaceId:"22222222-2222-4222-8222-222222222222",
  principalType:"webhook" as const,
  tacKeyId:"tac-202701-test-3001",
  sourceTenantId:"11111111-1111-4111-8111-111111111111",
  sourceWorkspaceId:"workspace-a",
  sourceGenerationEpoch:1
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.executeCommand.mockImplementation(async (_pool:unknown, spec:any) => {
    const queries:string[] = [];
    const tx = {
      operationId:"op-callback-1",
      client:{ query:vi.fn(async (sql:string) => {
        queries.push(sql);
        if (sql.includes("SELECT binding_id")) return { rows:[{binding_id:"44444444-4444-4444-8444-444444444444"}] };
        if (sql.includes("INSERT INTO app.transactional_inbox")) return { rows:[{id:"55555555-5555-4555-8555-555555555555"}] };
        throw new Error("Unexpected query: "+sql);
      }) }
    };
    const result = await spec.execute(tx);
    return {kind:"committed",result,queries};
  });
});

describe("TC Telegram callback durable inbox", () => {
  it("stores callback_query under webhook TAC and leaves it received for the CSAT consumer", async () => {
    const result = await executeInboundTelegramCallbackCommand({} as never,grant,grant.tacKeyId,{
      accountId:"bot-sales",callbackQueryId:"cbq-42",callbackData:"csat:rt-example:5",
      updateId:101,chatId:"900",messageId:77,fromUserId:"900"
    });

    expect(result).toMatchObject({
      kind:"committed",
      result:{inboxId:"55555555-5555-4555-8555-555555555555",duplicate:false,status:"received"}
    });
    const spec = mocks.executeCommand.mock.calls[0][1];
    expect(spec.namespace).toBe("channel.telegram.callback.receive");
    expect(spec.idempotencyKey).toMatch(/^telegram-callback:/);
    expect(spec.payload).toMatchObject({
      kind:"telegram.callback_query",accountId:"bot-sales",callbackQueryId:"cbq-42",
      callbackData:"csat:rt-example:5",updateId:101,chatId:"900",messageId:77
    });
  });

  it("rejects callback persistence under a worker grant", async () => {
    await expect(executeInboundTelegramCallbackCommand({} as never,{
      ...grant,principalType:"worker",tacKeyId:"tac-202701-test-2001"
    }, "tac-202701-test-2001", {
      accountId:"bot-sales",callbackQueryId:"cbq-42",callbackData:"csat:rt-example:5",updateId:101
    })).rejects.toThrow("dedicated webhook principal");
    expect(mocks.executeCommand).not.toHaveBeenCalled();
  });

  it("rejects malformed callback update ids before opening a transaction", async () => {
    await expect(executeInboundTelegramCallbackCommand({} as never,grant,grant.tacKeyId,{
      accountId:"bot-sales",callbackQueryId:"cbq-42",callbackData:"csat:rt-example:5",updateId:-1
    })).rejects.toThrow("valid update_id");
    expect(mocks.executeCommand).not.toHaveBeenCalled();
  });
});
