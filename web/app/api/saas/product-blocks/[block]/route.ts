import { randomUUID } from "node:crypto";
import { ApiError } from "@/lib/api/types";
import { guardTenantApi } from "@/lib/server/auth";
import { errorResponse, getServerStore, readJsonBody } from "@/lib/server/store";
import { workspaceContext } from "@/lib/server/workspaces/context";
import { canReadKnowledgeSource, canTransitionTicket, validateAssistantDefinition, validateImportPlan } from "@/lib/server/saas/product-blocks-contract";

export const runtime = "nodejs";
type Q = { rows: Record<string, unknown>[]; rowCount: number | null };
type Client = { query(sql: string, values?: unknown[]): Promise<Q> };
type Db = Client & { transaction<T>(fn: (client: Client) => Promise<T>): Promise<T> };
function db(): Db {
  const d = getServerStore().driver as unknown as Partial<Db>;
  if (getServerStore().driver.name !== "postgres" || !d.query || !d.transaction) throw new ApiError("unavailable", "PostgreSQL SaaS runtime is unavailable");
  return d as Db;
}
function ctx() {
  const c = workspaceContext();
  if (!c?.tenantId || !c.userId || !c.workspaceId || !c.tenantRole) throw new ApiError("unavailable", "Tenant authorization context is missing");
  return c as typeof c & { tenantId: string; userId: string; workspaceId: string; tenantRole: "tenant_admin" | "member" };
}
function obj(v: unknown): Record<string, unknown> {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new ApiError("validation", "Expected a JSON object");
  return v as Record<string, unknown>;
}
function str(v: unknown, field: string, max = 240): string {
  if (typeof v !== "string" || !v.trim() || v.trim().length > max) throw new ApiError("validation", `Invalid ${field}`);
  return v.trim();
}
const j = (v: unknown) => JSON.stringify(v);

async function getBlock(block: string): Promise<Response> {
  const c = ctx(), d = db();
  if (block === "ai") {
    const [a,k] = await Promise.all([
      d.query("SELECT id,code,display_name,status,current_version,created_at,updated_at FROM saas_assistants WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 200",[c.tenantId]),
      d.query("SELECT id,source_kind,display_name,status,version,last_synced_at,created_at FROM saas_knowledge_sources WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 200",[c.tenantId])
    ]);
    return Response.json({assistants:a.rows,knowledgeSources:k.rows});
  }
  if (block === "support") {
    const q = c.tenantRole === "tenant_admin"
      ? await d.query("SELECT id,requester_user_id,assignee_user_id,subject,status,priority,category,created_at,updated_at FROM saas_support_tickets WHERE tenant_id=$1 ORDER BY updated_at DESC LIMIT 200",[c.tenantId])
      : await d.query("SELECT id,requester_user_id,subject,status,priority,category,created_at,updated_at FROM saas_support_tickets WHERE tenant_id=$1 AND requester_user_id=$2 ORDER BY updated_at DESC LIMIT 200",[c.tenantId,c.userId]);
    return Response.json({tickets:q.rows});
  }
  if (block === "onboarding") {
    const [r,i] = await Promise.all([
      d.query("SELECT id,status,template_id,template_version,configuration,failure_code,started_at,completed_at,created_at FROM saas_onboarding_runs WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 100",[c.tenantId]),
      d.query("SELECT id,onboarding_run_id,source_format,target_workspace_id,status,row_count,accepted_count,rejected_count,mapping,validation_report,source_digest,created_at FROM saas_import_jobs WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 100",[c.tenantId])
    ]);
    return Response.json({runs:r.rows,importJobs:i.rows});
  }
  if (block === "commercial") {
    const [docs,accepts,terms] = await Promise.all([
      d.query("SELECT id,kind,version,content_sha256,effective_at,published_at FROM saas_legal_document_versions WHERE published_at IS NOT NULL AND effective_at<=now() ORDER BY kind,version DESC"),
      d.query("SELECT id,document_version_id,accepted_sha256,accepted_at FROM saas_tenant_legal_acceptances WHERE tenant_id=$1 ORDER BY accepted_at DESC",[c.tenantId]),
      d.query("SELECT id,version,terms_sha256,effective_at,published_at FROM saas_commercial_terms_versions WHERE published_at IS NOT NULL AND effective_at<=now() ORDER BY version DESC")
    ]);
    return Response.json({legalDocuments:docs.rows,acceptances:accepts.rows,commercialTerms:terms.rows});
  }
  throw new ApiError("not_found","Unknown product block");
}

async function postBlock(block: string, input: Record<string, unknown>): Promise<Response> {
  const c=ctx(), d=db();
  if (block === "ai") {
    const code=str(input.code,"code",64), name=str(input.name,"name",120);
    const mode=input.modelMode === "manual" ? "manual" : input.modelMode === "auto" ? "auto" : null;
    if (!mode) throw new ApiError("validation","modelMode must be auto or manual");
    const manual=input.manualModel == null ? null : obj(input.manualModel);
    const rules=Array.isArray(input.taskRules)?input.taskRules:[];
    const sources=Array.isArray(input.knowledgeSourceIds)?input.knowledgeSourceIds.map(x=>str(x,"knowledgeSourceId",64)):[];
    const permissions=Array.isArray(input.crmPermissions)?input.crmPermissions.map(x=>str(x,"crmPermission",120)):[];
    const limits=obj(input.assistantLimits??{}), id=randomUUID();
    const definition={id,name,modelMode:mode,manualModel:manual?{provider:str(manual.provider,"provider",80),model:str(manual.model,"model",160)}:null,taskRules:rules,knowledgeSourceIds:sources,crmPermissions:permissions,assistantLimits:limits,version:1};
    const errors=validateAssistantDefinition(definition as Parameters<typeof validateAssistantDefinition>[0]);
    if(errors.length) throw new ApiError("validation", "Invalid assistant definition: " + errors.join(", "));
    await d.transaction(async tx=>{
      if(sources.length){
        const found=await tx.query("SELECT id,tenant_id,status,allowed_user_ids,allowed_assistant_ids FROM saas_knowledge_sources WHERE tenant_id=$1 AND id=ANY($2::uuid[])",[c.tenantId,sources]);
        if(found.rows.length!==new Set(sources).size) throw new ApiError("validation","Knowledge source is outside this Tenant");
        for(const row of found.rows){
          const arr=(v:unknown):string[]|null=>v==null?null:Array.isArray(v)?v.map(String):null;
          if(!canReadKnowledgeSource({tenantId:c.tenantId,userId:c.userId,assistantId:id,source:{tenantId:String(row.tenant_id),sourceTenantId:String(row.tenant_id),status:String(row.status) as "active"|"disabled"|"pending",allowedUserIds:arr(row.allowed_user_ids),allowedAssistantIds:arr(row.allowed_assistant_ids)}})) throw new ApiError("validation","Knowledge source access denied");
        }
      }
      await tx.query("INSERT INTO saas_assistants(id,tenant_id,owner_user_id,code,display_name,status,current_version) VALUES($1,$2,$3,$4,$5,'draft',1)",[id,c.tenantId,c.userId,code,name]);
      await tx.query("INSERT INTO saas_assistant_versions(tenant_id,assistant_id,version,model_mode,manual_provider,manual_model,task_rules,knowledge_source_ids,crm_permissions,assistant_limits,created_by) VALUES($1,$2,1,$3,$4,$5,$6::jsonb,$7::jsonb,$8::jsonb,$9::jsonb,$10)",[c.tenantId,id,mode,manual?definition.manualModel?.provider:null,manual?definition.manualModel?.model:null,j(rules),j(sources),j(permissions),j(limits),c.userId]);
    });
    return Response.json({id,status:"draft",version:1},{status:201});
  }
  if (block === "support") {
    const id=randomUUID(), subject=str(input.subject,"subject",240), description=str(input.description,"description",10000);
    const priority=["low","normal","high","critical"].includes(String(input.priority))?String(input.priority):"normal";
    const category=typeof input.category==="string"?input.category.slice(0,80):null;
    await d.transaction(async tx=>{
      await tx.query("INSERT INTO saas_support_tickets(id,tenant_id,workspace_id,requester_user_id,subject,description,status,priority,category) VALUES($1,$2,$3,$4,$5,$6,'open',$7,$8)",[id,c.tenantId,c.workspaceId,c.userId,subject,description,priority,category]);
      await tx.query("INSERT INTO saas_support_ticket_events(id,tenant_id,ticket_id,actor_user_id,event_type,payload) VALUES($1,$2,$3,$4,'ticket.created',$5::jsonb)",[randomUUID(),c.tenantId,id,c.userId,j({priority,category})]);
    });
    return Response.json({id,status:"open"},{status:201});
  }
  if (block === "onboarding") {
    if(input.action==="create_run"){
      const id=randomUUID(), templateId=typeof input.templateId==="string"?input.templateId:null, config=obj(input.configuration??{});
      const version=templateId?Number(input.templateVersion):null;
      if(templateId && (!Number.isSafeInteger(version)||version!<1)) throw new ApiError("validation","A valid templateVersion is required");
      await d.query("INSERT INTO saas_onboarding_runs(id,tenant_id,status,template_id,template_version,configuration,created_by) VALUES($1,$2,'draft',$3,$4,$5::jsonb,$6)",[id,c.tenantId,templateId,version,j(config),c.userId]);
      return Response.json({id,status:"draft"},{status:201});
    }
    if(input.action==="create_import"){
      const format=String(input.sourceFormat), target=str(input.targetWorkspaceId,"targetWorkspaceId",64), rows=Number(input.rows??0);
      if(!["csv","json","xlsx","crm_export"].includes(format)) throw new ApiError("validation","Unsupported import format");
      const mappings=Array.isArray(input.mappings)?input.mappings.map((value)=>{ const mapping=obj(value); if(typeof mapping.required!=="boolean") throw new ApiError("validation","Mapping required flag must be boolean"); return {sourceField:str(mapping.sourceField,"sourceField",160),targetField:str(mapping.targetField,"targetField",120),required:mapping.required}; }):[];
      const errors=validateImportPlan({tenantId:c.tenantId,sourceFormat:format as "csv"|"json"|"xlsx"|"crm_export",mappings,rows,targetWorkspaceId:target,validationErrors:[]});
      if(errors.length) throw new ApiError("validation", "Invalid import plan: " + errors.join(", "));
      const digest=str(input.sourceDigest,"sourceDigest",64);
      if(!/^[a-f0-9]{64}$/.test(digest)) throw new ApiError("validation","sourceDigest must be SHA-256");
      const runId=typeof input.onboardingRunId==="string"?input.onboardingRunId:null, id=randomUUID();
      await d.query("INSERT INTO saas_import_jobs(id,tenant_id,onboarding_run_id,source_format,target_workspace_id,status,row_count,mapping,source_digest,created_by) VALUES($1,$2,$3,$4,$5,'pending',$6,$7::jsonb,$8,$9)",[id,c.tenantId,runId,format,target,rows,j(mappings),digest,c.userId]);
      return Response.json({id,status:"pending",executionEnabled:false},{status:201});
    }
    throw new ApiError("validation","Unknown onboarding action");
  }
  if (block === "commercial" && input.action === "accept_legal_document") {
    const documentId=str(input.documentVersionId,"documentVersionId",64), digest=str(input.acceptedSha256,"acceptedSha256",64).toLowerCase();
    if(!/^[a-f0-9]{64}$/.test(digest)) throw new ApiError("validation","Invalid SHA-256 digest");
    const found=await d.query("SELECT id,content_sha256,effective_at,published_at FROM saas_legal_document_versions WHERE id=$1",[documentId]), doc=found.rows[0];
    if(!doc||!doc.published_at||new Date(String(doc.effective_at)).getTime()>Date.now()||String(doc.content_sha256)!==digest) throw new ApiError("validation","Document is not current/published or digest does not match");
    const id=randomUUID();
    await d.query("INSERT INTO saas_tenant_legal_acceptances(id,tenant_id,document_version_id,accepted_by,accepted_sha256,accepted_at) VALUES($1,$2,$3,$4,$5,now()) ON CONFLICT(tenant_id,document_version_id) DO NOTHING",[id,c.tenantId,documentId,c.userId,digest]);
    const saved=await d.query("SELECT id,accepted_at,accepted_sha256 FROM saas_tenant_legal_acceptances WHERE tenant_id=$1 AND document_version_id=$2",[c.tenantId,documentId]);
    return Response.json(saved.rows[0],{status:201});
  }
  throw new ApiError("not_found","Unknown product block action");
}

export async function GET(req: Request,{params}:{params:Promise<{block:string}>}) {
  const denied=await guardTenantApi(req); if(denied) return denied;
  try { return await getBlock((await params).block); } catch(e) { return errorResponse(e); }
}
export async function POST(req: Request,{params}:{params:Promise<{block:string}>}) {
  const denied=await guardTenantApi(req); if(denied) return denied;
  try { return await postBlock((await params).block,obj(await readJsonBody(req))); } catch(e) { return errorResponse(e); }
}

export async function PATCH(req: Request,{params}:{params:Promise<{block:string}>}) {
  const denied=await guardTenantApi(req); if(denied) return denied;
  try {
    const block=(await params).block;
    if(block!=="support") throw new ApiError("not_found","Unknown product block");
    const c=ctx(), d=db(), input=obj(await readJsonBody(req));
    const action=str(input.action,"action",40);
    const ticketId=str(input.ticketId,"ticketId",64);
    if(action==="transition_ticket") {
      if(c.tenantRole!=="tenant_admin") throw new ApiError("forbidden","Only Tenant administrators may change ticket status");
      const next=str(input.status,"status",40);
      if(!["open","in_progress","waiting_customer","waiting_internal","resolved","closed"].includes(next)) throw new ApiError("validation","Invalid ticket status");
      const saved=await d.transaction(async tx=>{
        const current=await tx.query("SELECT id,status FROM saas_support_tickets WHERE tenant_id=$1 AND id=$2 FOR UPDATE",[c.tenantId,ticketId]);
        const ticket=current.rows[0];
        if(!ticket) throw new ApiError("not_found","Ticket not found");
        const from=String(ticket.status) as Parameters<typeof canTransitionTicket>[0];
        if(!canTransitionTicket(from,next as Parameters<typeof canTransitionTicket>[1])) throw new ApiError("conflict","Ticket status transition is not allowed");
        const updated=await tx.query("UPDATE saas_support_tickets SET status=$3, resolved_at=CASE WHEN $3='resolved' THEN COALESCE(resolved_at,now()) WHEN $3='open' THEN NULL ELSE resolved_at END, closed_at=CASE WHEN $3='closed' THEN COALESCE(closed_at,now()) WHEN $3<>'closed' THEN NULL ELSE closed_at END, updated_at=now() WHERE tenant_id=$1 AND id=$2 RETURNING id,status,updated_at",[c.tenantId,ticketId,next]);
        await tx.query("INSERT INTO saas_support_ticket_events(id,tenant_id,ticket_id,actor_user_id,event_type,payload) VALUES($1,$2,$3,$4,'ticket.status_changed',$5::jsonb)",[randomUUID(),c.tenantId,ticketId,c.userId,j({from,to:next})]);
        return updated.rows[0];
      });
      return Response.json(saved);
    }
    if(action==="add_comment") {
      const comment=str(input.comment,"comment",10000);
      const saved=await d.transaction(async tx=>{
        const ticket=await tx.query("SELECT id FROM saas_support_tickets WHERE tenant_id=$1 AND id=$2 AND ($3::boolean OR requester_user_id=$4) FOR UPDATE",[c.tenantId,ticketId,c.tenantRole==="tenant_admin",c.userId]);
        if(!ticket.rows[0]) throw new ApiError("not_found","Ticket not found");
        await tx.query("INSERT INTO saas_support_ticket_events(id,tenant_id,ticket_id,actor_user_id,event_type,payload) VALUES($1,$2,$3,$4,'ticket.comment_added',$5::jsonb)",[randomUUID(),c.tenantId,ticketId,c.userId,j({comment})]);
        await tx.query("UPDATE saas_support_tickets SET updated_at=now() WHERE tenant_id=$1 AND id=$2",[c.tenantId,ticketId]);
        return {ticketId,created:true};
      });
      return Response.json(saved,{status:201});
    }
    throw new ApiError("validation","Unknown support action");
  } catch(e) { return errorResponse(e); }
}
