import { randomUUID } from "node:crypto";
import type { CommandSpec, TxHandle } from "../tm";
import type { TransactionContext } from "../context";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CHANNELS = new Set(["telegram","avito","vk","email","web_widget","api","messenger"]);
const MODES = new Set(["ai","human","reading"]);
const DIRECTIONS = new Set(["in","out"]);
const MAX_TEXT = 10000;

function scope(context: TransactionContext): void {
  if (context.scope !== "workspace" || !context.workspaceId ||
      ![context.actorId,context.tenantId,context.workspaceId].every(v => UUID_RE.test(v))) {
    throw new Error("Communications commands require a mapped UUID Tenant/Workspace/user context");
  }
}
function key(value: string): string {
  const clean=value.trim();
  if (!clean || clean.length>160 || !/^[A-Za-z0-9._:-]+$/.test(clean)) throw new Error("A valid Idempotency-Key header is required");
  return clean;
}
function bounded(value: string, label: string, max: number): string {
  const clean=value.trim();
  if (!clean || clean.length>max) throw new Error("Invalid communications "+label);
  return clean;
}
function channel(value: string): string {
  const normalized = value === "phone" ? "api" : value === "site" ? "web_widget" : value;
  if (!CHANNELS.has(normalized)) throw new Error("Unsupported communications channel");
  return normalized;
}
function json(value: unknown): string {
  const encoded=JSON.stringify(value);
  if (encoded===undefined) throw new Error("Communications payload must be JSON serializable");
  return encoded;
}

export interface ConversationCreate {
  sourceId: string;
  contactId?: string|null;
  leadId?: string|null;
  agentId?: string|null;
  channel: string;
  mode?: "ai"|"human"|"reading";
  status?: "open"|"closed";
  externalId?: string|null;
  projection: Record<string,unknown>;
}
export interface MessageInput {
  direction: "in"|"out";
  text?: string|null;
  data?: Record<string,unknown>|null;
  authorUserId?: string|null;
  occurredAt?: string;
  sourceMessageId?: string|null;
}

/** Creates a durable conversation; source identity is unique within the workspace/channel. */
export function createConversationCommand(context: TransactionContext,keyId:string,idempotencyKey:string,input:ConversationCreate):CommandSpec<ConversationCreate,{id:string;sourceId:string}> {
  scope(context);
  const payload={...input,sourceId:bounded(input.sourceId,"conversation source ID",300),channel:channel(input.channel)};
  if (input.contactId && !UUID_RE.test(input.contactId)) throw new Error("Invalid conversation contact UUID");
  if (input.leadId && !UUID_RE.test(input.leadId)) throw new Error("Invalid conversation lead UUID");
  if (input.agentId && !UUID_RE.test(input.agentId)) throw new Error("Invalid conversation agent UUID");
  if (input.mode && !MODES.has(input.mode)) throw new Error("Invalid conversation mode");
  return {namespace:"communications.conversation.create",context,keyId,idempotencyKey:key(idempotencyKey),payload,
    execute:async(tx:TxHandle)=>{
      const externalId=payload.externalId??payload.sourceId;
      await tx.client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",[context.tenantId+":"+context.workspaceId+":"+payload.channel+":"+externalId]);
      const existing=await tx.client.query(
        "SELECT id,data FROM app.conversations WHERE tenant_id=$1 AND workspace_id=$2 AND channel=$3 AND external_id=$4 FOR UPDATE",
        [context.tenantId,context.workspaceId,payload.channel,externalId]);
      if(existing.rows.length) {
        const data=existing.rows[0].data as Record<string,unknown>;
        if(data?.legacy_id!==payload.sourceId) throw new Error("Conversation external identity is already bound to another source conversation");
        throw new Error("Conversation source ID already exists in this Tenant Workspace");
      }
      const id=randomUUID();
      const data={...payload.projection,legacy_id:payload.sourceId,legacyProjection:{version:1,sourceId:payload.sourceId,projection:payload.projection}};
      await tx.client.query(
        `INSERT INTO app.conversations(id,tenant_id,workspace_id,contact_id,lead_id,agent_id,channel,mode,status,external_id,data)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb)`,
        [id,context.tenantId,context.workspaceId,payload.contactId??null,payload.leadId??null,payload.agentId??null,
         payload.channel,payload.mode??"ai",payload.status??"open",externalId,json(data)]);
      await tx.audit({action:"communications.conversation.create",entityType:"conversation",entityId:id,payload:{sourceId:payload.sourceId,channel:payload.channel}});
      await tx.outbox({eventType:"communications.conversation.created",payload:{conversationId:id,sourceId:payload.sourceId,channel:payload.channel}});
      return {id,sourceId:payload.sourceId};
    }};
}

/** Updates mutable conversation state without allowing ownership or provider identity changes. */
export function updateConversationCommand(context:TransactionContext,keyId:string,idempotencyKey:string,sourceId:string,patch:{mode?:"ai"|"human"|"reading";status?:"open"|"closed";agentId?:string|null;projection?:Record<string,unknown>}):CommandSpec<{sourceId:string;patch:typeof patch},{id:string;sourceId:string}> {
  scope(context);
  const source=bounded(sourceId,"conversation source ID",300);
  if(!Object.keys(patch).length) throw new Error("Conversation patch is empty");
  if(patch.mode && !MODES.has(patch.mode)) throw new Error("Invalid conversation mode");
  if(patch.agentId && !UUID_RE.test(patch.agentId)) throw new Error("Invalid conversation agent UUID");
  const payload={sourceId:source,patch};
  return {namespace:"communications.conversation.update",context,keyId,idempotencyKey:key(idempotencyKey),payload,
    execute:async(tx)=>{
      const found=await tx.client.query(
        "SELECT id,data,mode,status,agent_id FROM app.conversations WHERE tenant_id=$1 AND workspace_id=$2 AND data->>'legacy_id'=$3 FOR UPDATE",
        [context.tenantId,context.workspaceId,source]);
      if(!found.rows.length) throw new Error("Conversation not found");
      const row=found.rows[0],old=(row.data??{}) as Record<string,unknown>;
      const data=patch.projection?{...old,...patch.projection,legacy_id:source,legacyProjection:{version:1,sourceId:source,projection:patch.projection}}:old;
      const result=await tx.client.query(
        `UPDATE app.conversations SET mode=$4,status=$5,agent_id=$6,data=$7::jsonb,updated_at=now()
          WHERE tenant_id=$1 AND workspace_id=$2 AND id=$3 RETURNING id`,
        [context.tenantId,context.workspaceId,String(row.id),patch.mode??String(row.mode),patch.status??String(row.status),
         patch.agentId===undefined?row.agent_id:patch.agentId,json(data)]);
      const id=String(result.rows[0].id);
      await tx.audit({action:"communications.conversation.update",entityType:"conversation",entityId:id,payload:{sourceId:source,fields:Object.keys(patch)}});
      await tx.outbox({eventType:"communications.conversation.updated",payload:{conversationId:id,sourceId:source,fields:Object.keys(patch)}});
      return {id,sourceId:source};
    }};
}

/** Persists one inbound/outbound message as a child row and emits its event atomically. */
export function appendConversationMessageCommand(context:TransactionContext,keyId:string,idempotencyKey:string,sourceConversationId:string,message:MessageInput):CommandSpec<{sourceConversationId:string;message:MessageInput},{id:string;conversationId:string}> {
  scope(context);
  const source=bounded(sourceConversationId,"conversation source ID",300);
  if(!DIRECTIONS.has(message.direction)) throw new Error("Invalid message direction");
  if((message.text??null)===null && !message.data) throw new Error("Message text or structured data is required");
  if(message.text && message.text.length>MAX_TEXT) throw new Error("Message text exceeds limit");
  if(message.authorUserId && !UUID_RE.test(message.authorUserId)) throw new Error("Invalid message author UUID");
  if(message.occurredAt && !Number.isFinite(Date.parse(message.occurredAt))) throw new Error("Invalid message timestamp");
  const payload={sourceConversationId:source,message};
  return {namespace:"communications.message.append",context,keyId,idempotencyKey:key(idempotencyKey),payload,
    execute:async(tx)=>{
      const found=await tx.client.query(
        "SELECT id,channel,external_id FROM app.conversations WHERE tenant_id=$1 AND workspace_id=$2 AND data->>'legacy_id'=$3 FOR UPDATE",
        [context.tenantId,context.workspaceId,source]);
      if(!found.rows.length) throw new Error("Conversation not found");
      const conversationId=String(found.rows[0].id);
      if (message.sourceMessageId) {
        const sourceMessageId=bounded(message.sourceMessageId,"provider message ID",300);
        await tx.client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",
          [context.tenantId+":"+context.workspaceId+":"+conversationId+":"+sourceMessageId]);
        const duplicate=await tx.client.query(
          "SELECT id,direction,text,data FROM app.messages WHERE tenant_id=$1 AND workspace_id=$2 AND conversation_id=$3 AND data->>'source_message_id'=$4 FOR UPDATE",
          [context.tenantId,context.workspaceId,conversationId,sourceMessageId]);
        if (duplicate.rows.length) {
          const row=duplicate.rows[0];
          const priorData=(row.data??{}) as Record<string,unknown>;
          const same=String(row.direction)===message.direction && (row.text??null)===(message.text??null) &&
            JSON.stringify(priorData.payload??null)===JSON.stringify(message.data??null);
          if (!same) throw new Error("Provider message identity was reused with a different payload");
          return {id:String(row.id),conversationId};
        }
      }
      const id=randomUUID();
      const data={...(message.data??{}),...(message.sourceMessageId?{source_message_id:message.sourceMessageId,payload:message.data??null}:{}),
        ...(message.occurredAt?{occurred_at:new Date(message.occurredAt).toISOString()}:{}),legacy_projection_version:1};
      await tx.client.query(
        `INSERT INTO app.messages(id,tenant_id,workspace_id,conversation_id,direction,author_user_id,text,data)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb)`,
        [id,context.tenantId,context.workspaceId,conversationId,message.direction,message.authorUserId??null,message.text??null,json(data)]);
      await tx.client.query("UPDATE app.conversations SET updated_at=now() WHERE tenant_id=$1 AND workspace_id=$2 AND id=$3",
        [context.tenantId,context.workspaceId,conversationId]);
      await tx.audit({action:"communications.message.append",entityType:"message",entityId:id,payload:{conversationId,direction:message.direction}});
      await tx.outbox({eventType:"communications.message.appended",payload:{messageId:id,conversationId,direction:message.direction}});
      if (message.direction === "out") {
        // This is a durable delivery intent only. A worker resolves the trusted
        // integration binding and performs provider I/O after this TX commits.
        await tx.outbox({eventType:"communications.message.delivery.requested",payload:{
          messageId:id,conversationId,channel:String(found.rows[0].channel),
          conversationExternalId:found.rows[0].external_id == null ? null : String(found.rows[0].external_id),
          providerIdempotencyKey:"tc-message:"+id
        }});
      }
      return {id,conversationId};
    }};
}


/** Archives a conversation as a durable tombstone; physical deletion is never used. */
export function archiveConversationCommand(
 context:TransactionContext,keyId:string,idempotencyKey:string,sourceId:string
):CommandSpec<{sourceId:string},{id:string;sourceId:string;archived:boolean}> {
 scope(context);
 const source=bounded(sourceId,"conversation source ID",300);
 return {namespace:"communications.conversation.archive",context,keyId,idempotencyKey:key(idempotencyKey),payload:{sourceId:source},
  execute:async(tx)=>{
   const found=await tx.client.query(
    "SELECT id,data FROM app.conversations WHERE tenant_id=$1 AND workspace_id=$2 AND data->>'legacy_id'=$3 FOR UPDATE",
    [context.tenantId,context.workspaceId,source]);
   if(!found.rows.length) throw new Error("Conversation not found");
   const row=found.rows[0],old=(row.data??{}) as Record<string,unknown>,id=String(row.id);
   if(old.txcore_archived===true) return {id,sourceId:source,archived:true};
   const data={...old,txcore_archived:true,txcore_archived_at:new Date().toISOString()};
   await tx.client.query(
    "UPDATE app.conversations SET status='closed',data=$4::jsonb,updated_at=now() WHERE tenant_id=$1 AND workspace_id=$2 AND id=$3",
    [context.tenantId,context.workspaceId,id,json(data)]);
   await tx.audit({action:"communications.conversation.archive",entityType:"conversation",entityId:id,payload:{sourceId:source}});
   await tx.outbox({eventType:"communications.conversation.archived",payload:{conversationId:id,sourceId:source}});
   return {id,sourceId:source,archived:true};
  }};
}
