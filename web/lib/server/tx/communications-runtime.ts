import { ApiError } from "@/lib/api/types";
import { issueTacAssertion } from "../tac/issuer";
import { releaseTacClient } from "../tac/pool-hygiene";
import { resolveTransactionContextFromRequest } from "./context";
import { executeCommand, type CommandResult } from "./tm";
import { getTransactionPool } from "./pool";
import {
  appendConversationMessageCommand, archiveConversationCommand, createConversationCommand, updateConversationCommand
} from "./commands/communications";

function tacKeyId(): string {
  const value=process.env.AIWS_TXCORE_TAC_KEY_ID;
  if(!value) throw new ApiError("unavailable","Transaction Core TAC key ID is not configured");
  return value;
}
function idem(req:Request):string {
  const value=req.headers.get("idempotency-key")?.trim();
  if(!value) throw new ApiError("validation","Для Communications mutation требуется заголовок Idempotency-Key");
  return value;
}
function sourceId(value:unknown):string {
  if(typeof value!=="string"||!value.trim()||value.length>300) throw new ApiError("validation","Некорректный ID диалога");
  return value.trim();
}
function tcChannel(value:unknown):string {
  if(typeof value!=="string") throw new ApiError("validation","Некорректный канал диалога");
  if(value==="whatsapp"||value==="max") return "messenger";
  if(value==="site") return "web_widget";
  return value;
}
function projectionOf(value:Record<string,unknown>):Record<string,unknown> {
  const {id:_id,...projection}=value;
  return projection;
}

export async function createConversationViaTransactionCore(req:Request,input:Record<string,unknown>):Promise<CommandResult<{id:string;sourceId:string}>> {
  const context=await resolveTransactionContextFromRequest(req);
  const source=sourceId(input.id);
  return executeCommand(await getTransactionPool(),createConversationCommand(context,tacKeyId(),idem(req),{
    sourceId:source,channel:tcChannel(input.channel),
    mode:input.mode==="human"||input.mode==="reading"?"human"===input.mode?"human":"reading":"ai",
    status:input.status==="closed"||input.status==="Обработано"?"closed":"open",
    externalId:typeof input.externalId==="string"?input.externalId:source,
    projection:projectionOf(input)
  }));
}

export async function updateConversationViaTransactionCore(req:Request,id:string,patch:Record<string,unknown>):Promise<CommandResult<{id:string;sourceId:string}>> {
  const context=await resolveTransactionContextFromRequest(req);
  const current=await readConversationWithContext(context,id);
  if(!current) throw new ApiError("not_found","Диалог не найден");
  const next:Record<string,unknown>={...current,...patch,id};
  const mode=next.mode==="human"||next.mode==="reading"?next.mode:"ai";
  const status=next.status==="closed"||next.status==="Обработано"?"closed":"open";
  return executeCommand(await getTransactionPool(),updateConversationCommand(context,tacKeyId(),idem(req),id,{
    mode,status,projection:projectionOf(next)
  }));
}

export async function archiveConversationViaTransactionCore(req:Request,id:string):Promise<CommandResult<{id:string;sourceId:string;archived:boolean}>> {
 const context=await resolveTransactionContextFromRequest(req);
 return executeCommand(await getTransactionPool(),archiveConversationCommand(context,tacKeyId(),idem(req),id));
}

export async function appendConversationMessageViaTransactionCore(
 req:Request,id:string,input:{from:"client"|"ai"|"human";text:string;note?:string|null}
):Promise<CommandResult<{id:string;conversationId:string}>> {
 const context=await resolveTransactionContextFromRequest(req);
 return executeCommand(await getTransactionPool(),appendConversationMessageCommand(context,tacKeyId(),idem(req),id,{
  direction:input.from==="client"?"in":"out",text:input.text,
  authorUserId:input.from==="human"?context.actorId:null,
  data:{from:input.from,note:input.note??null}
 }));
}

async function readConversationsWithContext(context:Awaited<ReturnType<typeof resolveTransactionContextFromRequest>>,id?:string):Promise<Record<string,unknown>[]> {
 const assertion=issueTacAssertion(context,tacKeyId());
 const pool=await getTransactionPool(),client=await pool.connect();
 try {
  await client.query("BEGIN READ ONLY");
  await client.query("SET LOCAL statement_timeout='5s'");
  await client.query("SELECT app.fn_actor_establish($1,$2,$3,$4,$5,$6,$7,$8)",
   [assertion.keyId,assertion.nonce,assertion.until,assertion.actorId,assertion.tenantId,assertion.workspaceId,assertion.scope,assertion.signature]);
  const actor=await client.query("SELECT app.fn_session_actor_type() AS actor_type");
  if(actor.rows[0]?.actor_type!=="user") throw new ApiError("forbidden","Communications read requires user TAC");
  const rows=await client.query(
   `SELECT id,data,channel,mode,status,updated_at FROM app.conversations
     WHERE tenant_id=$1 AND workspace_id=$2 AND ($3::text IS NULL OR data->>'legacy_id'=$3)
     ORDER BY updated_at DESC,id`,[context.tenantId,context.workspaceId,id??null]);
  const result:Record<string,unknown>[]=[];
  for(const row of rows.rows){
   const data=(row.data??{}) as Record<string,unknown>;
   const envelope=(data.legacyProjection??{}) as Record<string,unknown>;
   const projection=(envelope.projection??data) as Record<string,unknown>;
   const messages=await client.query(
    `SELECT direction,text,data,created_at FROM app.messages
      WHERE tenant_id=$1 AND workspace_id=$2 AND conversation_id=$3 ORDER BY created_at,id`,
    [context.tenantId,context.workspaceId,String(row.id)]);
   const appended=messages.rows.map(m=>{
    const md=(m.data??{}) as Record<string,unknown>;
    return {from:md.from??(m.direction==="in"?"client":"human"),text:m.text??"",...(md.note?{note:md.note}:{}),createdAt:new Date(String(m.created_at)).toISOString()};
   });
   result.push({...projection,id:String(data.legacy_id??row.id),messages:[...(Array.isArray(projection.messages)?projection.messages:[]),...appended],
    channel:projection.channel??row.channel,mode:row.mode,status:projection.status??row.status});
  }
  await client.query("COMMIT");
  return result;
 }catch(error){try{await client.query("ROLLBACK")}catch{/* preserve */}throw error}
 finally{await releaseTacClient(client)}
}
export async function readConversationsViaTransactionCore(req:Request):Promise<Record<string,unknown>[]>{
 return readConversationsWithContext(await resolveTransactionContextFromRequest(req));
}
export async function readConversationViaTransactionCore(req:Request,id:string):Promise<Record<string,unknown>|null>{
 return (await readConversationsWithContext(await resolveTransactionContextFromRequest(req),id))[0]??null;
}
async function readConversationWithContext(context:Awaited<ReturnType<typeof resolveTransactionContextFromRequest>>,id:string){
 return (await readConversationsWithContext(context,id))[0]??null;
}
export function communicationsCommandResponse<R>(result:CommandResult<R>,status:number):Response{
 if(result.kind==="conflict")return Response.json({code:"idempotency_conflict"},{status:409});
 if(result.kind==="busy")return Response.json({code:"operation_busy",operationId:result.operationId},{status:409});
 if(status===204&&(result.kind==="committed"||result.kind==="replay")) return new Response(null,{status:204});
 return Response.json(result.kind==="committed"||result.kind==="replay"?result.result:null,{status});
}
