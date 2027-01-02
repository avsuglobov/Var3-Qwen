import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  readTelegramBlock: vi.fn(),
  writeTelegramBlock: vi.fn(),
  getServerStore: vi.fn(),
  resolveRouting: vi.fn(),
  tgFetchIncoming: vi.fn(),
  tgErrorText: vi.fn(),
  getTransactionPool: vi.fn(),
  readIntegrationAccountCursor: vi.fn(),
  withCurrentWorkerIntegrationAccount: vi.fn(),
  executeAdvanceIntegrationAccountCursorCommand: vi.fn(),
  executeInboundTelegramCommand: vi.fn()
}));

vi.mock("@/lib/server/secrets", () => ({
  readTelegramBlock: mocks.readTelegramBlock,
  writeTelegramBlock: mocks.writeTelegramBlock
}));
vi.mock("@/lib/server/store", () => ({ getServerStore: mocks.getServerStore }));
vi.mock("@/lib/server/routing", () => ({ resolveRouting: mocks.resolveRouting }));
vi.mock("@/lib/server/telegram/channel", () => ({
  tgFetchIncoming: mocks.tgFetchIncoming,
  tgErrorText: mocks.tgErrorText
}));
vi.mock("@/lib/server/tx/pool", () => ({ getTransactionPool: mocks.getTransactionPool }));
vi.mock("@/lib/server/tx/postgres-integration-secret-repository", () => ({
  readIntegrationAccountCursor: mocks.readIntegrationAccountCursor,
  withCurrentWorkerIntegrationAccount: mocks.withCurrentWorkerIntegrationAccount
}));
vi.mock("@/lib/server/tx/commands/inbound", () => ({
  executeAdvanceIntegrationAccountCursorCommand: mocks.executeAdvanceIntegrationAccountCursorCommand,
  executeInboundTelegramCommand: mocks.executeInboundTelegramCommand
}));

import { telegramPollTickTc } from "@/lib/server/telegram/tc-poller";

const bot = { id:"bot-sales", name:"Sales bot", token:"legacy-secret-not-used" };
const credential = { ...bot, token:"vault-token" };
const scope = {
  tenantId:"11111111-1111-4111-8111-111111111111",
  workspaceId:"22222222-2222-4222-8222-222222222222",
  sourceTenantId:"11111111-1111-4111-8111-111111111111",
  sourceWorkspaceId:"workspace-a",generationEpoch:1,
  actorId:"33333333-3333-4333-8333-333333333333",principal:"worker" as const,
  tacKeyId:"tac-202701-test-2002"
};
const grant = {
  principalId:scope.actorId,tenantId:scope.tenantId,workspaceId:scope.workspaceId,
  principalType:"worker" as const,tacKeyId:scope.tacKeyId,
  sourceTenantId:scope.sourceTenantId,sourceWorkspaceId:scope.sourceWorkspaceId,
  sourceGenerationEpoch:1
};
const message = {
  externalId:"900:15",from:"900",fromName:"Telegram Customer",subject:null,
  date:Date.parse("2027-01-02T10:00:00.000Z"),text:"Hello",
  attachments:[],meta:{
    botId:"bot-sales",chatType:"private",username:"customer",messageId:"15",
    updateId:101,phone:"+1 (555) 123-4567",isBot:0
  }
};
function block() { return { bots:[bot],pollIntervalSec:10,lastError:{},lastOkAt:{} }; }

beforeEach(() => {
  vi.clearAllMocks();
  mocks.readTelegramBlock.mockReturnValue(block());
  mocks.writeTelegramBlock.mockImplementation(() => undefined);
  mocks.getServerStore.mockReturnValue({
    api:{
      reference:{funnels:vi.fn(async()=>[{id:"fn-sales",stages:["new"]}])},
      agents:{list:vi.fn(async()=>[{id:"agent-sales"}])}
    }
  });
  mocks.resolveRouting.mockReturnValue({agentId:"agent-sales"});
  mocks.tgErrorText.mockImplementation((error: unknown)=>error instanceof Error?error.message:"error");
  mocks.getTransactionPool.mockResolvedValue({});
  mocks.withCurrentWorkerIntegrationAccount.mockImplementation(async(
    _provider:string,_accountKey:string,_audience:string,
    action:(credential:unknown,scope:unknown,grant:unknown)=>Promise<unknown>
  )=>action(credential,scope,grant));
  mocks.executeAdvanceIntegrationAccountCursorCommand.mockResolvedValue({kind:"committed"});
  mocks.executeInboundTelegramCommand.mockResolvedValue({
    kind:"committed",result:{duplicate:false,leadCreated:true}
  });
});

describe("TC-native Telegram poller",()=>{
  it("initializes the TC cursor and skips historical backlog on first run",async()=>{
    mocks.readIntegrationAccountCursor.mockResolvedValue(null);
    mocks.tgFetchIncoming.mockResolvedValue({messages:[message],callbacks:[],cursor:102});

    const result=await telegramPollTickTc();

    expect(result).toMatchObject({bots:1,fetched:0,leadsCreated:0,errors:{}});
    expect(mocks.executeAdvanceIntegrationAccountCursorCommand).toHaveBeenCalledWith(
      {},grant,grant.tacKeyId,expect.objectContaining({
        provider:"telegram",accountId:"bot-sales",cursorOrder:101
      })
    );
    expect(mocks.executeInboundTelegramCommand).not.toHaveBeenCalled();
  });

  it("commits Telegram messages with chat type, phone, media bytes and TC projection seed",async()=>{
    mocks.readIntegrationAccountCursor.mockResolvedValue({
      cursorEpoch:"telegram-update-v1",cursorOrder:100,cursorValue:{offset:101}
    });
    const withMedia={
      ...message,
      attachments:[{filename:"photo.png",contentType:"image/png",size:3,bytes:Buffer.from("png")}]
    };
    mocks.tgFetchIncoming.mockResolvedValue({messages:[withMedia],callbacks:[],cursor:102});

    const result=await telegramPollTickTc();

    expect(result).toMatchObject({fetched:1,leadsCreated:1,errors:{}});
    expect(mocks.executeInboundTelegramCommand).toHaveBeenCalledWith(
      {},grant,grant.tacKeyId,expect.objectContaining({
        accountId:"bot-sales",chatId:"900",messageId:"15",updateId:101,
        phone:"+1 (555) 123-4567",chatType:"private",
        attachments:[expect.objectContaining({name:"photo.png",size:3,bytes:Buffer.from("png")})],
        legacyProjection:expect.objectContaining({sourceAgentId:"agent-sales",funnelId:"fn-sales",stageId:"new"})
      })
    );
  });

  it("does not advance past CSAT callbacks until the TC callback projection is ready",async()=>{
    mocks.readIntegrationAccountCursor.mockResolvedValue({
      cursorEpoch:"telegram-update-v1",cursorOrder:100,cursorValue:{offset:101}
    });
    mocks.tgFetchIncoming.mockResolvedValue({
      messages:[message],callbacks:[{id:"cb-1",data:"csat:rt-test:5"}],cursor:103
    });

    const result=await telegramPollTickTc();

    expect(result.errors["Sales bot"]).toContain("CSAT callback projection is not ready");
    expect(mocks.executeInboundTelegramCommand).not.toHaveBeenCalled();
    expect(mocks.executeAdvanceIntegrationAccountCursorCommand).not.toHaveBeenCalled();
  });

  it("leaves webhook-configured bots on the webhook path",async()=>{
    mocks.readTelegramBlock.mockReturnValue({
      ...block(),bots:[{...bot,webhookUrl:"https://example.test/hook"}]
    });

    const result=await telegramPollTickTc();

    expect(result.errors).toEqual({});
    expect(mocks.withCurrentWorkerIntegrationAccount).not.toHaveBeenCalled();
  });
});
