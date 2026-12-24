import { randomUUID } from "node:crypto";
import { ApiError } from "@/lib/api/types";
import { guardTenantApi } from "@/lib/server/auth";
import { errorResponse, getServerStore, readJsonBody } from "@/lib/server/store";
import { workspaceContext } from "@/lib/server/workspaces/context";
import { provisionTenantWorkspace } from "@/lib/server/tenant-control-plane";
import { canReadKnowledgeSource, canTransitionOnboarding, canTransitionTicket, escalationRecipients, validateAssistantDefinition, validateImportPlan, validateSlaPolicy } from "@/lib/server/saas/product-blocks-contract";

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
    const [a,k,v] = await Promise.all([
      d.query("SELECT id,code,display_name,status,current_version,created_at,updated_at FROM saas_assistants WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 200",[c.tenantId]),
      d.query("SELECT s.id,s.source_kind,s.display_name,s.status,s.version,s.last_synced_at,s.created_at FROM saas_knowledge_sources s WHERE s.tenant_id=$1 AND ($2::boolean OR ((s.allowed_user_ids IS NULL OR s.allowed_user_ids @> jsonb_build_array($3::text)) AND (s.allowed_assistant_ids IS NULL OR EXISTS (SELECT 1 FROM saas_assistants a WHERE a.tenant_id=s.tenant_id AND a.id::text IN (SELECT jsonb_array_elements_text(s.allowed_assistant_ids)) AND a.status='active')))) ORDER BY s.created_at DESC LIMIT 200",[c.tenantId,c.tenantRole==="tenant_admin",c.userId]),
      d.query("SELECT assistant_id,version,model_mode,manual_provider,manual_model,task_rules,knowledge_source_ids,crm_permissions,assistant_limits,created_by,created_at FROM saas_assistant_versions WHERE tenant_id=$1 ORDER BY assistant_id,version DESC LIMIT 1000",[c.tenantId])
    ]);
    return Response.json({assistants:a.rows,knowledgeSources:k.rows,assistantVersions:v.rows});
  }
  if (block === "support") {
    const [q,policies,incidents,components] = await Promise.all([
      c.tenantRole === "tenant_admin"
        ? d.query("SELECT t.id,t.workspace_id,w.plan AS workspace_plan,t.requester_user_id,t.assignee_user_id,t.subject,t.status,t.priority,t.category,t.first_response_at,t.resolved_at,t.closed_at,t.created_at,t.updated_at FROM saas_support_tickets t LEFT JOIN workspaces w ON w.id=t.workspace_id WHERE t.tenant_id=$1 ORDER BY t.updated_at DESC LIMIT 200",[c.tenantId])
        : d.query("SELECT t.id,t.workspace_id,w.plan AS workspace_plan,t.requester_user_id,t.subject,t.status,t.priority,t.category,t.first_response_at,t.resolved_at,t.closed_at,t.created_at,t.updated_at FROM saas_support_tickets t LEFT JOIN workspaces w ON w.id=t.workspace_id WHERE t.tenant_id=$1 AND t.requester_user_id=$2 ORDER BY t.updated_at DESC LIMIT 200",[c.tenantId,c.userId]),
      d.query("SELECT id,plan_code,first_response_minutes,resolution_minutes,business_calendar_id,escalation_rules,version,created_at FROM saas_support_sla_policies WHERE tenant_id=$1 OR tenant_id IS NULL ORDER BY plan_code,version DESC LIMIT 200",[c.tenantId]),
      d.query("SELECT id,incident_key,title,severity,status,summary,started_at,resolved_at FROM saas_support_incidents WHERE public_visible=TRUE ORDER BY started_at DESC LIMIT 100",[]),
      d.query("SELECT id,component_key,display_name,status,updated_at FROM saas_support_status_components ORDER BY display_name LIMIT 100",[])
    ]);
    const now=Date.now();
    const tickets=q.rows.map(ticket=>{
      const policy=policies.rows.find(row=>String(row.plan_code)===String(ticket.workspace_plan) && row.tenant_id!=null)
        ?? policies.rows.find(row=>String(row.plan_code)===String(ticket.workspace_plan) && row.tenant_id==null);
      if(!policy) return {...ticket,sla:null};
      const createdAt=new Date(String(ticket.created_at)).getTime();
      const elapsedMinutes=Number.isFinite(createdAt)?Math.max(0,Math.floor((now-createdAt)/60000)):0;
      const rules=Array.isArray(policy.escalation_rules)?policy.escalation_rules as Array<{afterMinutes:number;priorityAtLeast:"low"|"normal"|"high"|"critical";notifyRole:string}>:[];
      const calendarConfigured=policy.business_calendar_id!=null;
      return {...ticket,sla:{
        policyVersion:policy.version,
        firstResponseDueAt:!calendarConfigured&&policy.first_response_minutes!=null?new Date(createdAt+Number(policy.first_response_minutes)*60000).toISOString():null,
        resolutionDueAt:!calendarConfigured&&policy.resolution_minutes!=null?new Date(createdAt+Number(policy.resolution_minutes)*60000).toISOString():null,
        firstResponseBreached:!calendarConfigured&&policy.first_response_minutes!=null&&!ticket.first_response_at&&elapsedMinutes>=Number(policy.first_response_minutes),
        resolutionBreached:!calendarConfigured&&policy.resolution_minutes!=null&&!ticket.resolved_at&&elapsedMinutes>=Number(policy.resolution_minutes),
        escalationRoles:escalationRecipients({priority:String(ticket.priority) as "low"|"normal"|"high"|"critical",elapsedMinutes,rules}),
        businessCalendarCalculation:calendarConfigured?"deferred":"elapsed_time"
      }};
    });
    const visibleIncidentIds=incidents.rows.map(row=>String(row.id));
    const updates=visibleIncidentIds.length
      ? await d.query("SELECT incident_id,status,message,created_by,created_at FROM saas_support_incident_updates WHERE incident_id=ANY($1::uuid[]) ORDER BY created_at DESC LIMIT 500",[visibleIncidentIds])
      : {rows:[]};
    const ticketIds=tickets.map(ticket=>String(ticket.id));
    const ticketEvents=ticketIds.length
      ? await d.query("SELECT ticket_id,actor_user_id,event_type,payload,created_at FROM saas_support_ticket_events WHERE tenant_id=$1 AND ticket_id=ANY($2::uuid[]) ORDER BY created_at DESC LIMIT 1000",[c.tenantId,ticketIds])
      : {rows:[]};
    return Response.json({tickets,ticketEvents:ticketEvents.rows,slaPolicies:policies.rows,incidents:incidents.rows,components:components.rows,incidentUpdates:updates.rows});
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

async function patchAiBlock(input: Record<string, unknown>): Promise<Response> {
  const c=ctx(), d=db();
  const assistantId=str(input.assistantId,"assistantId",64);
  const action=str(input.action,"action",40);
  if(action==="create_version") {
    const definitionInput=obj(input.definition);
    const mode=definitionInput.modelMode==="manual"?"manual":definitionInput.modelMode==="auto"?"auto":null;
    if(!mode) throw new ApiError("validation","modelMode must be auto or manual");
    const manual=definitionInput.manualModel==null?null:obj(definitionInput.manualModel);
    const rules=Array.isArray(definitionInput.taskRules)?definitionInput.taskRules:[];
    const sources=Array.isArray(definitionInput.knowledgeSourceIds)?definitionInput.knowledgeSourceIds.map(x=>str(x,"knowledgeSourceId",64)):[];
    const permissions=Array.isArray(definitionInput.crmPermissions)?definitionInput.crmPermissions.map(x=>str(x,"crmPermission",120)):[];
    const limits=obj(definitionInput.assistantLimits??{});
    const owner=await d.query("SELECT owner_user_id,status FROM saas_assistants WHERE tenant_id=$1 AND id=$2",[c.tenantId,assistantId]);
    if(!owner.rows[0]) throw new ApiError("not_found","Assistant not found");
    if(c.tenantRole!=="tenant_admin" && String(owner.rows[0].owner_user_id)!==c.userId) throw new ApiError("forbidden","Only the assistant owner or Tenant administrator may create a version");
    const version=Number(definitionInput.version);
    if(!Number.isSafeInteger(version)||version<1) throw new ApiError("validation","A positive version is required");
    const definition={id:assistantId,name:str(definitionInput.name,"name",120),modelMode:mode,manualModel:manual?{provider:str(manual.provider,"provider",80),model:str(manual.model,"model",160)}:null,taskRules:rules,knowledgeSourceIds:sources,crmPermissions:permissions,assistantLimits:limits,version};
    const errors=validateAssistantDefinition(definition as Parameters<typeof validateAssistantDefinition>[0]);
    if(errors.length) throw new ApiError("validation","Invalid assistant definition: "+errors.join(", "));
    const saved=await d.transaction(async tx=>{
      const locked=await tx.query("SELECT current_version FROM saas_assistants WHERE tenant_id=$1 AND id=$2 FOR UPDATE",[c.tenantId,assistantId]);
      if(!locked.rows[0]) throw new ApiError("not_found","Assistant not found");
      const latest=await tx.query("SELECT COALESCE(MAX(version),0)::int AS version FROM saas_assistant_versions WHERE tenant_id=$1 AND assistant_id=$2",[c.tenantId,assistantId]);
      if(version!==Number(latest.rows[0]?.version??0)+1) throw new ApiError("conflict","Assistant version must be the next sequential version");
      if(sources.length) {
        const found=await tx.query("SELECT id,tenant_id,status,allowed_user_ids,allowed_assistant_ids FROM saas_knowledge_sources WHERE tenant_id=$1 AND id=ANY($2::uuid[])",[c.tenantId,sources]);
        if(found.rows.length!==new Set(sources).size) throw new ApiError("validation","A knowledge source is outside this Tenant");
        for(const row of found.rows) {
          const arr=(value:unknown):string[]|null=>value==null?null:Array.isArray(value)?value.map(String):null;
          if(!canReadKnowledgeSource({tenantId:c.tenantId,userId:c.userId,assistantId,source:{tenantId:String(row.tenant_id),sourceTenantId:String(row.tenant_id),status:String(row.status)==="active"?"active":String(row.status)==="disabled"?"disabled":"pending",allowedUserIds:arr(row.allowed_user_ids),allowedAssistantIds:arr(row.allowed_assistant_ids)}})) throw new ApiError("forbidden","Knowledge source access denied");
        }
      }
      await tx.query("INSERT INTO saas_assistant_versions(tenant_id,assistant_id,version,model_mode,manual_provider,manual_model,task_rules,knowledge_source_ids,crm_permissions,assistant_limits,created_by) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9::jsonb,$10::jsonb,$11)",[c.tenantId,assistantId,version,mode,definition.manualModel?.provider??null,definition.manualModel?.model??null,j(rules),j(sources),j(permissions),j(limits),c.userId]);
      return {assistantId,version,status:"draft"};
    });
    return Response.json(saved,{status:201});
  }
  if(action==="publish_version") {
    if(c.tenantRole!=="tenant_admin") throw new ApiError("forbidden","Only Tenant administrators may publish assistants");
    const version=Number(input.version);
    if(!Number.isSafeInteger(version)||version<1) throw new ApiError("validation","A positive version is required");
    const saved=await d.transaction(async tx=>{
      const assistant=await tx.query("SELECT id FROM saas_assistants WHERE tenant_id=$1 AND id=$2 FOR UPDATE",[c.tenantId,assistantId]);
      if(!assistant.rows[0]) throw new ApiError("not_found","Assistant not found");
      const selected=await tx.query("SELECT knowledge_source_ids FROM saas_assistant_versions WHERE tenant_id=$1 AND assistant_id=$2 AND version=$3",[c.tenantId,assistantId,version]);
      if(!selected.rows[0]) throw new ApiError("not_found","Assistant version not found");
      const sourceIds=Array.isArray(selected.rows[0].knowledge_source_ids)?(selected.rows[0].knowledge_source_ids as unknown[]).map(String):[];
      if(sourceIds.length) {
        const found=await tx.query("SELECT id,tenant_id,status,allowed_user_ids,allowed_assistant_ids FROM saas_knowledge_sources WHERE tenant_id=$1 AND id=ANY($2::uuid[])",[c.tenantId,sourceIds]);
        if(found.rows.length!==new Set(sourceIds).size) throw new ApiError("conflict","A referenced knowledge source is no longer available");
        for(const row of found.rows) {
          const arr=(value:unknown):string[]|null=>value==null?null:Array.isArray(value)?value.map(String):null;
          if(!canReadKnowledgeSource({tenantId:c.tenantId,userId:c.userId,assistantId,source:{tenantId:String(row.tenant_id),sourceTenantId:String(row.tenant_id),status:String(row.status)==="active"?"active":String(row.status)==="disabled"?"disabled":"pending",allowedUserIds:arr(row.allowed_user_ids),allowedAssistantIds:arr(row.allowed_assistant_ids)}})) throw new ApiError("conflict","A referenced knowledge source is inactive or inaccessible");
        }
      }
      const updated=await tx.query("UPDATE saas_assistants SET status='active',current_version=$3,updated_at=now() WHERE tenant_id=$1 AND id=$2 RETURNING id,status,current_version,updated_at",[c.tenantId,assistantId,version]);
      return updated.rows[0];
    });
    return Response.json(saved);
  }
  if(action==="disable_knowledge_source" || action==="update_knowledge_source_access") {
    if(c.tenantRole!=="tenant_admin") throw new ApiError("forbidden","Only Tenant administrators may manage knowledge source access");
    const sourceId=str(input.sourceId,"sourceId",64);
    const saved=await d.transaction(async tx=>{
      const current=await tx.query("SELECT id,status FROM saas_knowledge_sources WHERE tenant_id=$1 AND id=$2 FOR UPDATE",[c.tenantId,sourceId]);
      if(!current.rows[0]) throw new ApiError("not_found","Knowledge source not found");
      if(action==="disable_knowledge_source") {
        await tx.query("UPDATE saas_knowledge_sources SET status='disabled',version=version+1 WHERE tenant_id=$1 AND id=$2",[c.tenantId,sourceId]);
        return {id:sourceId,status:"disabled"};
      }
      const users=input.allowedUserIds==null?null:Array.isArray(input.allowedUserIds)?input.allowedUserIds.map(x=>str(x,"allowedUserId",160)):undefined;
      const assistants=input.allowedAssistantIds==null?null:Array.isArray(input.allowedAssistantIds)?input.allowedAssistantIds.map(x=>str(x,"allowedAssistantId",64)):undefined;
      if(users===undefined||assistants===undefined) throw new ApiError("validation","Access allowlists must be arrays or null");
      if(users && new Set(users).size!==users.length) throw new ApiError("validation","Duplicate user in knowledge source allowlist");
      if(assistants && new Set(assistants).size!==assistants.length) throw new ApiError("validation","Duplicate assistant in knowledge source allowlist");
      if(users?.length) {
        const members=await tx.query("SELECT user_id FROM saas_tenant_memberships WHERE tenant_id=$1 AND status='active' AND user_id=ANY($2::text[])",[c.tenantId,users]);
        if(members.rows.length!==users.length) throw new ApiError("validation","Knowledge source user allowlist contains a non-member");
      }
      if(assistants?.length) {
        const found=await tx.query("SELECT id FROM saas_assistants WHERE tenant_id=$1 AND id=ANY($2::uuid[])",[c.tenantId,assistants]);
        if(found.rows.length!==assistants.length) throw new ApiError("validation","Knowledge source assistant allowlist contains an assistant outside this Tenant");
      }
      await tx.query("UPDATE saas_knowledge_sources SET allowed_user_ids=$3::jsonb,allowed_assistant_ids=$4::jsonb,version=version+1 WHERE tenant_id=$1 AND id=$2",[c.tenantId,sourceId,users===null?null:j(users),assistants===null?null:j(assistants)]);
      return {id:sourceId,status:String(current.rows[0].status),accessUpdated:true};
    });
    return Response.json(saved);
  }
  if(action==="disable") {
    if(c.tenantRole!=="tenant_admin") throw new ApiError("forbidden","Only Tenant administrators may disable assistants");
    const saved=await d.query("UPDATE saas_assistants SET status='disabled',updated_at=now() WHERE tenant_id=$1 AND id=$2 AND status IN ('draft','active') RETURNING id,status,current_version,updated_at",[c.tenantId,assistantId]);
    if(!saved.rows[0]) throw new ApiError("not_found","Assistant not found or cannot be disabled");
    return Response.json(saved.rows[0]);
  }
  throw new ApiError("validation","Unknown AI assistant action");
}

async function postBlock(block: string, input: Record<string, unknown>): Promise<Response> {
  const c=ctx(), d=db();
  if (block === "ai") {
    if(input.action==="create_knowledge_source") {
      if(c.tenantRole!=="tenant_admin") throw new ApiError("forbidden","Only Tenant administrators may register knowledge sources");
      const sourceKind=str(input.sourceKind,"sourceKind",16);
      if(!["file","document","url","sync"].includes(sourceKind)) throw new ApiError("validation","Unsupported knowledge source kind");
      const sourceRef=str(input.sourceRef,"sourceRef",2048);
      if(sourceKind==="url") {
        let parsed:URL;
        try { parsed=new URL(sourceRef); } catch { throw new ApiError("validation","Knowledge URL is invalid"); }
        if(parsed.protocol!=="https:" || parsed.username || parsed.password) throw new ApiError("validation","Knowledge URLs must use HTTPS and must not contain credentials");
      }
      const displayName=str(input.displayName,"displayName",240);
      const allowedUserIds=input.allowedUserIds==null?null:Array.isArray(input.allowedUserIds)?input.allowedUserIds.map(x=>str(x,"allowedUserId",160)):undefined;
      const allowedAssistantIds=input.allowedAssistantIds==null?null:Array.isArray(input.allowedAssistantIds)?input.allowedAssistantIds.map(x=>str(x,"allowedAssistantId",64)):undefined;
      if(allowedUserIds===undefined||allowedAssistantIds===undefined) throw new ApiError("validation","Access allowlists must be arrays or null");
      if(allowedUserIds && new Set(allowedUserIds).size!==allowedUserIds.length) throw new ApiError("validation","Duplicate user in knowledge source allowlist");
      if(allowedAssistantIds && new Set(allowedAssistantIds).size!==allowedAssistantIds.length) throw new ApiError("validation","Duplicate assistant in knowledge source allowlist");
      const id=randomUUID();
      await d.transaction(async tx=>{
        if(allowedUserIds?.length) {
          const members=await tx.query("SELECT user_id FROM saas_tenant_memberships WHERE tenant_id=$1 AND status='active' AND user_id=ANY($2::text[])",[c.tenantId,allowedUserIds]);
          if(members.rows.length!==allowedUserIds.length) throw new ApiError("validation","Knowledge source user allowlist contains a non-member");
        }
        if(allowedAssistantIds?.length) {
          const assistants=await tx.query("SELECT id FROM saas_assistants WHERE tenant_id=$1 AND id=ANY($2::uuid[])",[c.tenantId,allowedAssistantIds]);
          if(assistants.rows.length!==allowedAssistantIds.length) throw new ApiError("validation","Knowledge source assistant allowlist contains an assistant outside this Tenant");
        }
        await tx.query("INSERT INTO saas_knowledge_sources(id,tenant_id,source_kind,source_ref,display_name,status,allowed_user_ids,allowed_assistant_ids,created_by) VALUES($1,$2,$3,$4,$5,'pending',$6::jsonb,$7::jsonb,$8)",[id,c.tenantId,sourceKind,sourceRef,displayName,allowedUserIds===null?null:j(allowedUserIds),allowedAssistantIds===null?null:j(allowedAssistantIds),c.userId]);
      });
      return Response.json({id,status:"pending",version:1,ingestionEnabled:false},{status:201});
    }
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
  if (block === "support" && input.action==="create_sla_policy") {
    if(c.tenantRole!=="tenant_admin") throw new ApiError("forbidden","Only Tenant administrators may configure SLA policies");
    const planCode=str(input.planCode,"planCode",64);
    const first=input.firstResponseMinutes==null?null:Number(input.firstResponseMinutes);
    const resolution=input.resolutionMinutes==null?null:Number(input.resolutionMinutes);
    const calendar=input.businessCalendarId==null?null:str(input.businessCalendarId,"businessCalendarId",120);
    const rules=Array.isArray(input.escalationRules)?input.escalationRules.map(value=>{
      const rule=obj(value);
      const priorityAtLeast=str(rule.priorityAtLeast,"priorityAtLeast",20);
      if(!["low","normal","high","critical"].includes(priorityAtLeast)) throw new ApiError("validation","Invalid escalation priority");
      return {afterMinutes:Number(rule.afterMinutes),priorityAtLeast:priorityAtLeast as "low"|"normal"|"high"|"critical",notifyRole:str(rule.notifyRole,"notifyRole",120)};
    }):[];
    const errors=validateSlaPolicy({planCode,firstResponseMinutes:first,resolutionMinutes:resolution,businessCalendarId:calendar,escalationRules:rules});
    if(errors.length) throw new ApiError("validation","Invalid SLA policy: "+errors.join(", "));
    const saved=await d.transaction(async tx=>{
      await tx.query("SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))",[c.tenantId,planCode]);
      const next=await tx.query("SELECT COALESCE(MAX(version),0)::int+1 AS version FROM saas_support_sla_policies WHERE tenant_id=$1 AND plan_code=$2",[c.tenantId,planCode]);
      const id=randomUUID(), version=Number(next.rows[0]?.version??1);
      await tx.query("INSERT INTO saas_support_sla_policies(id,tenant_id,plan_code,first_response_minutes,resolution_minutes,business_calendar_id,escalation_rules,version) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8)",[id,c.tenantId,planCode,first,resolution,calendar,j(rules),version]);
      return {id,planCode,version};
    });
    return Response.json(saved,{status:201});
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
    if(input.action==="provision_workspace") {
      if(c.tenantRole!=="tenant_admin") throw new ApiError("forbidden","Only Tenant administrators may provision a Workspace");
      const onboardingRunId=str(input.onboardingRunId,"onboardingRunId",64);
      const name=str(input.name,"name",100);
      try {
        const provisioned=await provisionTenantWorkspace({actorUserId:c.userId,tenantId:c.tenantId,name,onboardingRunId});
        return Response.json({onboardingRunId,status:"active",...provisioned},{status:201});
      } catch(error) {
        if(error instanceof ApiError) throw error;
        throw new ApiError("conflict",error instanceof Error?error.message:"Workspace provisioning failed");
      }
    }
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
    const input=obj(await readJsonBody(req));
    if(block==="ai") return await patchAiBlock(input);
    if(block==="onboarding") {
      const c=ctx(), d=db(), action=str(input.action,"action",40);
      if(action!=="transition_run") throw new ApiError("validation","Unknown onboarding action");
      if(c.tenantRole!=="tenant_admin") throw new ApiError("forbidden","Only Tenant administrators may change onboarding state");
      const runId=str(input.onboardingRunId,"onboardingRunId",64);
      const next=str(input.status,"status",20);
      if(!["draft","provisioning","active","failed","cancelled"].includes(next)) throw new ApiError("validation","Invalid onboarding status");
      if(next==="active") throw new ApiError("conflict","Use provision_workspace to complete onboarding atomically");
      const failureCode=next==="failed"?str(input.failureCode,"failureCode",120):null;
      const saved=await d.transaction(async tx=>{
        const current=await tx.query("SELECT id,status FROM saas_onboarding_runs WHERE tenant_id=$1 AND id=$2 FOR UPDATE",[c.tenantId,runId]);
        if(!current.rows[0]) throw new ApiError("not_found","Onboarding run not found");
        const from=String(current.rows[0].status) as Parameters<typeof canTransitionOnboarding>[0];
        if(!canTransitionOnboarding(from,next as Parameters<typeof canTransitionOnboarding>[1])) throw new ApiError("conflict","Onboarding state transition is not allowed");
        const updated=await tx.query("UPDATE saas_onboarding_runs SET status=$3,started_at=CASE WHEN $3='provisioning' THEN COALESCE(started_at,now()) ELSE started_at END,completed_at=CASE WHEN $3 IN ('failed','cancelled') THEN now() ELSE completed_at END,failure_code=$4 WHERE tenant_id=$1 AND id=$2 RETURNING id,status,started_at,completed_at,failure_code",[c.tenantId,runId,next,failureCode]);
        return updated.rows[0];
      });
      return Response.json(saved);
    }
    if(block!=="support") throw new ApiError("not_found","Unknown product block");
    const c=ctx(), d=db();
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
    if(action==="assign_ticket" || action==="set_priority" || action==="record_first_response") {
      if(c.tenantRole!=="tenant_admin") throw new ApiError("forbidden","Only Tenant administrators may manage ticket assignment and SLA response");
      const saved=await d.transaction(async tx=>{
        const current=await tx.query("SELECT id,status,priority,assignee_user_id,first_response_at FROM saas_support_tickets WHERE tenant_id=$1 AND id=$2 FOR UPDATE",[c.tenantId,ticketId]);
        const ticket=current.rows[0];
        if(!ticket) throw new ApiError("not_found","Ticket not found");
        if(action==="assign_ticket") {
          const assignee=str(input.assigneeUserId,"assigneeUserId",160);
          const member=await tx.query("SELECT user_id FROM saas_tenant_memberships WHERE tenant_id=$1 AND user_id=$2 AND status='active'",[c.tenantId,assignee]);
          if(!member.rows[0]) throw new ApiError("validation","Assignee must be an active Tenant member");
          await tx.query("UPDATE saas_support_tickets SET assignee_user_id=$3,updated_at=now() WHERE tenant_id=$1 AND id=$2",[c.tenantId,ticketId,assignee]);
          await tx.query("INSERT INTO saas_support_ticket_events(id,tenant_id,ticket_id,actor_user_id,event_type,payload) VALUES($1,$2,$3,$4,'ticket.assigned',$5::jsonb)",[randomUUID(),c.tenantId,ticketId,c.userId,j({from:ticket.assignee_user_id??null,to:assignee})]);
          return {ticketId,assigneeUserId:assignee};
        }
        if(action==="set_priority") {
          const priority=str(input.priority,"priority",20);
          if(!["low","normal","high","critical"].includes(priority)) throw new ApiError("validation","Invalid ticket priority");
          await tx.query("UPDATE saas_support_tickets SET priority=$3,updated_at=now() WHERE tenant_id=$1 AND id=$2",[c.tenantId,ticketId,priority]);
          await tx.query("INSERT INTO saas_support_ticket_events(id,tenant_id,ticket_id,actor_user_id,event_type,payload) VALUES($1,$2,$3,$4,'ticket.priority_changed',$5::jsonb)",[randomUUID(),c.tenantId,ticketId,c.userId,j({from:ticket.priority,to:priority})]);
          return {ticketId,priority};
        }
        if(ticket.first_response_at) return {ticketId,firstResponseAt:ticket.first_response_at,alreadyRecorded:true};
        const response=await tx.query("UPDATE saas_support_tickets SET first_response_at=now(),updated_at=now() WHERE tenant_id=$1 AND id=$2 AND first_response_at IS NULL RETURNING first_response_at",[c.tenantId,ticketId]);
        await tx.query("INSERT INTO saas_support_ticket_events(id,tenant_id,ticket_id,actor_user_id,event_type,payload) VALUES($1,$2,$3,$4,'ticket.first_response_recorded','{}'::jsonb)",[randomUUID(),c.tenantId,ticketId,c.userId]);
        return {ticketId,firstResponseAt:response.rows[0]?.first_response_at};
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
