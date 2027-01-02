import { describe,expect,it,vi } from "vitest";
import { appendConversationMessageCommand,archiveConversationCommand,createConversationCommand,updateConversationCommand } from "@/lib/server/tx/commands/communications";
import type { TransactionContext } from "@/lib/server/tx/context";
import type { TxHandle } from "@/lib/server/tx/tm";

const context:TransactionContext={
 actorId:"11111111-1111-4111-8111-111111111111",
 tenantId:"22222222-2222-4222-8222-222222222222",
 workspaceId:"33333333-3333-4333-8333-333333333333",
 scope:"workspace",principal:"user",sourceTenantId:"22222222-2222-4222-8222-222222222222",
 sourceWorkspaceId:"legacy-workspace-a",sourceGenerationEpoch:1
};
function fakeTx(rows:(sql:string,values?:unknown[])=>Record<string,unknown>[] = ()=>[]) {
 const calls:Array<{sql:string;values?:unknown[]}>=[];
 const audits:unknown[]=[],outbox:unknown[]=[];
 const tx={client:{query:vi.fn(async(sql:string,values?:unknown[])=>{calls.push({sql,values});return {rows:rows(sql,values),rowCount:1};}),release:vi.fn()},
 operationId:"44444444-4444-4444-8444-444444444444",
 audit:vi.fn(async(e:unknown)=>{audits.push(e);}),outbox:vi.fn(async(e:unknown)=>{outbox.push(e);})} as unknown as TxHandle;
 return {tx,calls,audits,outbox};
}
describe("Transaction Core communications commands",()=>{
 it("creates a workspace-fenced conversation and emits audit/outbox",async()=>{
  const f=fakeTx();
  const spec=createConversationCommand(context,"tac-test","conv-create-1",{
   sourceId:"legacy-conv-1",channel:"site",mode:"human",projection:{contactName:"Example"}
  });
  const result=await spec.execute(f.tx);
  expect(result.sourceId).toBe("legacy-conv-1");
  expect(f.calls.some(c=>c.sql.includes("pg_advisory_xact_lock"))).toBe(true);
  expect(f.calls.some(c=>c.sql.includes("INSERT INTO app.conversations"))).toBe(true);
  expect(f.calls.find(c=>c.sql.includes("INSERT INTO app.conversations"))?.values?.[6]).toBe("web_widget");
  expect(f.audits).toHaveLength(1);
  expect(f.outbox).toMatchObject([{eventType:"communications.conversation.created"}]);
 });
 it("rejects a duplicate source/external conversation identity",async()=>{
  const f=fakeTx(sql=>sql.includes("SELECT id,data FROM app.conversations")?[{id:"55555555-5555-4555-8555-555555555555",data:{legacy_id:"legacy-conv-1"}}]:[]);
  const spec=createConversationCommand(context,"tac-test","conv-create-2",{sourceId:"legacy-conv-1",channel:"telegram",projection:{}});
  await expect(spec.execute(f.tx)).rejects.toThrow("already exists");
  expect(f.calls.some(c=>c.sql.includes("INSERT INTO app.conversations"))).toBe(false);
 });
 it("updates conversation state without allowing ownership mutation",async()=>{
  const f=fakeTx(sql=>sql.includes("SELECT id,data,mode,status,agent_id")?[{id:"55555555-5555-4555-8555-555555555555",data:{legacy_id:"legacy-conv-1"},mode:"ai",status:"open",agent_id:null}]:
   sql.includes("UPDATE app.conversations")?[{id:"55555555-5555-4555-8555-555555555555"}]:[]);
  const spec=updateConversationCommand(context,"tac-test","conv-update-1","legacy-conv-1",{mode:"human",status:"closed"});
  const result=await spec.execute(f.tx);
  expect(result.sourceId).toBe("legacy-conv-1");
  expect(f.calls.some(c=>c.sql.includes("UPDATE app.conversations SET mode="))).toBe(true);
  expect(f.audits).toHaveLength(1);expect(f.outbox).toHaveLength(1);
 });
 it("appends a message as a durable child row in the same command",async()=>{
  const f=fakeTx(sql=>sql.includes("SELECT id,channel,external_id FROM app.conversations")?[{id:"55555555-5555-4555-8555-555555555555",channel:"telegram",external_id:"chat-42"}]:[]);
  const spec=appendConversationMessageCommand(context,"tac-test","msg-append-1","legacy-conv-1",{
   direction:"out",text:"Hello",sourceMessageId:"provider-msg-1",occurredAt:"2027-01-02T10:00:00.000Z"
  });
  const result=await spec.execute(f.tx);
  expect(result.conversationId).toBe("55555555-5555-4555-8555-555555555555");
  expect(f.calls.some(c=>c.sql.includes("INSERT INTO app.messages"))).toBe(true);
  expect(f.calls.some(c=>c.sql.includes("UPDATE app.conversations SET updated_at"))).toBe(true);
  expect(f.audits).toHaveLength(1);
  expect(f.outbox).toMatchObject([
   {eventType:"communications.message.appended"},
   {eventType:"communications.message.delivery.requested",payload:{
    messageId:result.id,conversationId:result.conversationId,channel:"telegram",
    conversationExternalId:"chat-42",providerIdempotencyKey:"tc-message:"+result.id
   }}
  ]);
 });
 it("fails closed for malformed identity and empty message",()=>{
  expect(()=>createConversationCommand(context,"tac-test","bad key",{sourceId:"x",channel:"not-a-channel",projection:{}})).toThrow();
  expect(()=>appendConversationMessageCommand(context,"tac-test","msg-bad","legacy-conv-1",{direction:"in"})).toThrow();
 });
});
