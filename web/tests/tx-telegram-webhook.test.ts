import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(()=>({
  resolveMappedTenantServiceIdentity:vi.fn(),runWithWorkspace:vi.fn(),withCurrentWebhookIntegrationAccount:vi.fn(),
  getTransactionPool:vi.fn(),executeInboundTelegramCallbackCommand:vi.fn(),executeInboundTelegramCommand:vi.fn(),
  tgIncomingOfUpdate:vi.fn(),tgAnswerCallbackQuery:vi.fn(),telegramSecretMatches:vi.fn(),
  getServerStore:vi.fn(),resolveRouting:vi.fn()
}));
vi.mock("@/lib/server/workspaces/context",()=>({runWithWorkspace:mocks.runWithWorkspace}));
vi.mock("@/lib/server/workspaces",()=>({resolveMappedTenantServiceIdentity:mocks.resolveMappedTenantServiceIdentity}));
vi.mock("@/lib/server/tx/postgres-integration-secret-repository",()=>({withCurrentWebhookIntegrationAccount:mocks.withCurrentWebhookIntegrationAccount}));
vi.mock("@/lib/server/tx/pool",()=>({getTransactionPool:mocks.getTransactionPool}));
vi.mock("@/lib/server/tx/commands/inbound",()=>({
  executeInboundTelegramCallbackCommand:mocks.executeInboundTelegramCallbackCommand,
  executeInboundTelegramCommand:mocks.executeInboundTelegramCommand
}));
vi.mock("@/lib/server/telegram/channel",()=>({tgIncomingOfUpdate:mocks.tgIncomingOfUpdate}));
vi.mock("@/lib/server/telegram/api",()=>({tgAnswerCallbackQuery:mocks.tgAnswerCallbackQuery}));
vi.mock("@/lib/server/telegram/handle",()=>({telegramSecretMatches:mocks.telegramSecretMatches}));
vi.mock("@/lib/server/store",()=>({getServerStore:mocks.getServerStore}));
vi.mock("@/lib/server/routing",()=>({resolveRouting:mocks.resolveRouting}));

import { POST } from "@/app/api/hook/telegram/tc/[workspaceId]/[botId]/route";

const identity={workspaceId:"workspace-a",tenantId:"11111111-1111-4111-8111-111111111111",scopeGenerationEpoch:7};
const grant={
  principalId:"33333333-3333-4333-8333-333333333333",tenantId:identity.tenantId,
  workspaceId:"22222222-2222-4222-8222-222222222222",principalType:"webhook" as const,
  tacKeyId:"tac-202701-test-3001",sourceTenantId:identity.tenantId,
  sourceWorkspaceId:"workspace-a",sourceGenerationEpoch:7
};
const bot={id:"bot-a",name:"Sales",token:"vault-token",webhookSecret:"secret"};
const message={
  externalId:"900:15",from:"900",fromName:"Customer",date:Date.parse("2027-01-02T10:00:00Z"),
  text:"hello",attachments:[],meta:{botId:"bot-a",messageId:"15",updateId:101,chatType:"private",isBot:0}
};

function request(payload:unknown){return new Request("https://example.test/api/hook/telegram/tc/workspace-a/bot-a",{
  method:"POST",headers:{"content-type":"application/json","x-telegram-bot-api-secret-token":"secret"},
  body:JSON.stringify(payload)
});}
const ctx={params:Promise.resolve({workspaceId:"workspace-a",botId:"bot-a"})};

beforeEach(()=>{
  vi.clearAllMocks();
  mocks.resolveMappedTenantServiceIdentity.mockResolvedValue(identity);
  mocks.runWithWorkspace.mockImplementation(async(_ws:string,fn:()=>Promise<Response>,scope:unknown)=>fn());
  mocks.withCurrentWebhookIntegrationAccount.mockImplementation(async(_provider:string,_id:string,_audience:string,fn:Function)=>fn(bot,{tenantId:identity.tenantId,workspaceId:grant.workspaceId,sourceTenantId:identity.tenantId,sourceWorkspaceId:"workspace-a",generationEpoch:7,actorId:grant.principalId,principal:"webhook",tacKeyId:grant.tacKeyId},grant));
  mocks.getTransactionPool.mockResolvedValue({});
  mocks.getServerStore.mockReturnValue({api:{
    reference:{funnels:vi.fn(async()=>[{id:"fn-sales",stages:["new"]}])},
    agents:{list:vi.fn(async()=>[{id:"agent-a"}])}
  }});
  mocks.resolveRouting.mockReturnValue({agentId:"agent-a"});
  mocks.telegramSecretMatches.mockReturnValue(true);
  mocks.tgAnswerCallbackQuery.mockResolvedValue(true);
  mocks.executeInboundTelegramCommand.mockResolvedValue({kind:"committed",result:{duplicate:false}});
  mocks.executeInboundTelegramCallbackCommand.mockResolvedValue({kind:"committed",result:{duplicate:false,status:"received"}});
  mocks.tgIncomingOfUpdate.mockResolvedValue(message);
});

describe("isolated TC Telegram webhook",()=>{
  it("uses mapped generation scope and persists a message through the TC inbound command",async()=>{
    const response=await POST(request({update_id:101,message:{}}),ctx);
    expect(response.status).toBe(200);
    expect(mocks.runWithWorkspace).toHaveBeenCalledWith("workspace-a",expect.any(Function),expect.objectContaining({
      tenantId:identity.tenantId,scopeGenerationEpoch:7,actorType:"public_route_anonymous"
    }));
    expect(mocks.withCurrentWebhookIntegrationAccount).toHaveBeenCalledWith("telegram","bot-a","telegram-webhook",expect.any(Function));
    expect(mocks.executeInboundTelegramCommand).toHaveBeenCalledWith({},grant,grant.tacKeyId,expect.objectContaining({
      accountId:"bot-a",chatId:"900",messageId:"15",updateId:101,
      legacyProjection:expect.objectContaining({sourceAgentId:"agent-a",funnelId:"fn-sales",stageId:"new"})
    }));
  });

  it("durably stores callback_query before answering Telegram",async()=>{
    const response=await POST(request({update_id:102,callback_query:{id:"cbq-1",data:"csat:rt-test:5",from:{id:900},message:{message_id:7,chat:{id:900}}}}),ctx);
    expect(response.status).toBe(200);
    expect(mocks.executeInboundTelegramCallbackCommand).toHaveBeenCalledWith({},grant,grant.tacKeyId,expect.objectContaining({
      accountId:"bot-a",callbackQueryId:"cbq-1",callbackData:"csat:rt-test:5",updateId:102
    }));
    expect(mocks.executeInboundTelegramCallbackCommand.mock.invocationCallOrder[0])
      .toBeLessThan(mocks.tgAnswerCallbackQuery.mock.invocationCallOrder[0]);
  });

  it("returns retryable 503 when durable callback persistence fails",async()=>{
    mocks.executeInboundTelegramCallbackCommand.mockRejectedValue(new Error("db unavailable"));
    const response=await POST(request({update_id:102,callback_query:{id:"cbq-1",data:"csat:rt-test:5"}}),ctx);
    expect(response.status).toBe(503);
    expect(mocks.tgAnswerCallbackQuery).not.toHaveBeenCalled();
  });

  it("rejects an unmapped Workspace before touching webhook credentials",async()=>{
    mocks.resolveMappedTenantServiceIdentity.mockResolvedValue(null);
    const response=await POST(request({update_id:101,message:{}}),ctx);
    expect(response.status).toBe(404);
    expect(mocks.withCurrentWebhookIntegrationAccount).not.toHaveBeenCalled();
  });
});
