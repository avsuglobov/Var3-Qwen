import { createHash, randomUUID } from "node:crypto";
import { MAX_BYTES } from "@/lib/importer";
import { parseServerCsv } from "@/lib/importer/server-csv";
import { parseServerXlsx } from "@/lib/importer/server-xlsx";
import { ApiError } from "@/lib/api/types";
import { guardTenantApi } from "@/lib/server/auth";
import { errorResponse, getServerStore, readJsonBody } from "@/lib/server/store";
import { runWithWorkspace, workspaceContext } from "@/lib/server/workspaces/context";
import { provisionTenantWorkspace } from "@/lib/server/tenant-control-plane";
import { leadSchema } from "@/lib/schemas";
import { attachmentTextOf } from "@/lib/server/ai/doc-text";
import { assistantVersionReadProjection, canReadKnowledgeSource, commercialReadProjection, canTransitionImport, canTransitionOnboarding, canTransitionPayment, canTransitionRefund, canTransitionTicket, escalationRecipients, validateAssistantDefinition, validateImportPlan, validateRefundRequest, validateSlaPolicy, resolveImportRowRecovery, summarizeImportRowOutcomes, reconcileImportSnapshot } from "@/lib/server/saas/product-blocks-contract";

export const runtime = "nodejs";
type Q = { rows: Record<string, unknown>[]; rowCount: number | null };
type Client = { query(sql: string, values?: unknown[]): Promise<Q> };
type LockClient = Client & { release(error?: Error | boolean): void };
type Db = Client & { transaction<T>(fn: (client: Client) => Promise<T>): Promise<T>; connect(): Promise<LockClient> };
function db(): Db {
  const d = getServerStore().driver as unknown as Partial<Db>;
  if (getServerStore().driver.name !== "postgres" || !d.query || !d.transaction || !d.connect) throw new ApiError("unavailable", "PostgreSQL SaaS runtime with session locks is unavailable");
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
function uuid(v: unknown, field: string): string {
  const value=str(v,field,36);
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) throw new ApiError("validation", `Invalid ${field}`);
  return value;
}
const j = (v: unknown) => JSON.stringify(v);

async function getBlock(block: string, searchParams?: URLSearchParams): Promise<Response> {
  const c = ctx(), d = db();
  if (block === "ai") {
    const [a,k,v] = await Promise.all([
      d.query("SELECT id,owner_user_id,code,display_name,status,current_version,created_at,updated_at FROM saas_assistants WHERE tenant_id=$1 AND ($2::boolean OR status='active' OR owner_user_id=$3) ORDER BY created_at DESC LIMIT 200",[c.tenantId,c.tenantRole==="tenant_admin",c.userId]),
      d.query("SELECT s.id,s.source_kind,s.display_name,s.status,s.version,s.last_synced_at,s.created_at FROM saas_knowledge_sources s WHERE s.tenant_id=$1 AND ($2::boolean OR (s.status='active' AND (s.allowed_user_ids IS NULL OR s.allowed_user_ids @> jsonb_build_array($3::text)) AND (s.allowed_assistant_ids IS NULL OR EXISTS (SELECT 1 FROM saas_assistants a WHERE a.tenant_id=s.tenant_id AND a.id::text IN (SELECT jsonb_array_elements_text(s.allowed_assistant_ids)) AND a.status='active')))) ORDER BY s.created_at DESC LIMIT 200",[c.tenantId,c.tenantRole==="tenant_admin",c.userId]),
      (() => {
        const projection = assistantVersionReadProjection(c.tenantRole);
        return projection.ownerOnly
          ? d.query("SELECT v.assistant_id,v.version,v.model_mode,v.manual_provider,v.manual_model,v.system_instruction,v.task_rules,v.knowledge_source_ids,v.crm_permissions,v.assistant_limits,v.created_by,v.created_at FROM saas_assistant_versions v INNER JOIN saas_assistants a ON a.tenant_id=v.tenant_id AND a.id=v.assistant_id WHERE v.tenant_id=$1 AND a.owner_user_id=$2 ORDER BY v.assistant_id,v.version DESC LIMIT 1000",[c.tenantId,c.userId])
          : d.query("SELECT assistant_id,version,model_mode,manual_provider,manual_model,system_instruction,task_rules,knowledge_source_ids,crm_permissions,assistant_limits,created_by,created_at FROM saas_assistant_versions WHERE tenant_id=$1 ORDER BY assistant_id,version DESC LIMIT 1000",[c.tenantId]);
      })()
    ]);
    const assistants=a.rows.map(({owner_user_id,...assistant})=>({
      ...assistant,
      capabilities:{
        canCreateVersion:c.tenantRole==="tenant_admin"||String(owner_user_id)===c.userId,
        canPublish:c.tenantRole==="tenant_admin",
        canDisable:c.tenantRole==="tenant_admin"
      }
    }));
    return Response.json({assistants,knowledgeSources:k.rows,assistantVersions:v.rows,capabilities:{canCreateAssistant:true}});
  }
  if (block === "support") {
    const [q,incidents,components,subscriptions,inAppNotifications] = await Promise.all([
      c.tenantRole === "tenant_admin"
        ? d.query("SELECT t.id,t.workspace_id,w.plan AS workspace_plan,t.requester_user_id,t.assignee_user_id,t.subject,t.status,t.priority,t.category,t.first_response_at,t.resolved_at,t.closed_at,t.created_at,t.updated_at FROM saas_support_tickets t LEFT JOIN workspaces w ON w.id=t.workspace_id WHERE t.tenant_id=$1 ORDER BY t.updated_at DESC LIMIT 200",[c.tenantId])
        : d.query("SELECT t.id,t.workspace_id,w.plan AS workspace_plan,t.requester_user_id,t.subject,t.status,t.priority,t.category,t.first_response_at,t.resolved_at,t.closed_at,t.created_at,t.updated_at FROM saas_support_tickets t LEFT JOIN workspaces w ON w.id=t.workspace_id WHERE t.tenant_id=$1 AND t.requester_user_id=$2 ORDER BY t.updated_at DESC LIMIT 200",[c.tenantId,c.userId]),
      d.query("SELECT id,incident_key,title,severity,status,summary,started_at,resolved_at FROM saas_support_incidents WHERE public_visible=TRUE ORDER BY started_at DESC LIMIT 100",[]),
      d.query("SELECT id,component_key,display_name,status,updated_at FROM saas_support_status_components ORDER BY display_name LIMIT 100",[]),
      d.query("SELECT id,channel,event_types,enabled,created_at FROM saas_support_notification_subscriptions WHERE tenant_id=$1 AND recipient_ref=$2 ORDER BY created_at DESC",[c.tenantId,c.userId]),
      d.query("SELECT n.id,n.incident_id,n.event_type,n.status,n.created_at FROM saas_support_notifications n INNER JOIN saas_support_incidents i ON i.id=n.incident_id AND i.public_visible=TRUE WHERE n.tenant_id=$1 AND n.recipient_ref=$2 AND n.channel='in_app' ORDER BY n.created_at DESC LIMIT 100",[c.tenantId,c.userId])
    ]);
    const ticketPlans=[...new Set(q.rows.map(ticket=>String(ticket.workspace_plan??"")).filter(Boolean))];
    const policies=ticketPlans.length
      ? await d.query(
          c.tenantRole === "tenant_admin"
            ? "SELECT id,tenant_id,plan_code,first_response_minutes,resolution_minutes,business_calendar_id,escalation_rules,version,created_at FROM saas_support_sla_policies WHERE tenant_id=$1 OR tenant_id IS NULL ORDER BY plan_code,version DESC LIMIT 200"
            : "SELECT id,tenant_id,plan_code,first_response_minutes,resolution_minutes,business_calendar_id,escalation_rules,version,created_at FROM saas_support_sla_policies WHERE (tenant_id=$1 OR tenant_id IS NULL) AND plan_code=ANY($2::text[]) ORDER BY plan_code,version DESC LIMIT 200",
          c.tenantRole === "tenant_admin" ? [c.tenantId] : [c.tenantId,ticketPlans]
        )
      : {rows:[]};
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
        resolutionBreached:!calendarConfigured&&policy.resolution_minutes!=null&&!ticket.resolved_at&&!ticket.closed_at&&elapsedMinutes>=Number(policy.resolution_minutes),
        escalationRoles:c.tenantRole!=="tenant_admin"||["resolved","closed"].includes(String(ticket.status))?[]:escalationRecipients({priority:String(ticket.priority) as "low"|"normal"|"high"|"critical",elapsedMinutes,rules}),
        businessCalendarCalculation:calendarConfigured?"deferred":"elapsed_time"
      }};
    });
    const visibleIncidentIds=incidents.rows.map(row=>String(row.id));
    const updates=visibleIncidentIds.length
      ? await d.query("SELECT incident_id,status,message,created_by,created_at FROM saas_support_incident_updates WHERE incident_id=ANY($1::uuid[]) ORDER BY created_at DESC LIMIT 500",[visibleIncidentIds])
      : {rows:[]};
    const ticketIds=q.rows.map(ticket=>String(ticket.id));
    const ticketEvents=ticketIds.length
      ? await d.query("SELECT ticket_id,actor_user_id,event_type,payload,created_at FROM saas_support_ticket_events WHERE tenant_id=$1 AND ticket_id=ANY($2::uuid[]) ORDER BY created_at DESC LIMIT 1000",[c.tenantId,ticketIds])
      : {rows:[]};
    return Response.json({tickets,ticketEvents:ticketEvents.rows,slaPolicies:c.tenantRole==="tenant_admin"?policies.rows:[],incidents:incidents.rows,components:components.rows,incidentUpdates:updates.rows,notificationSubscriptions:subscriptions.rows,inAppNotifications:inAppNotifications.rows,notificationDispatchEnabled:false});
  }
  if (block === "onboarding") {
    const importJobId=searchParams?.get("importJobId");
    if(importJobId) {
      if(c.tenantRole!=="tenant_admin") throw new ApiError("forbidden","Only Tenant administrators may inspect import row outcomes");
      const jobId=uuid(importJobId,"importJobId");
      const afterRowRaw=searchParams?.get("afterRow")??"0";
      const limitRaw=searchParams?.get("limit")??"100";
      const afterRow=Number(afterRowRaw), requestedLimit=Number(limitRaw);
      if(!Number.isSafeInteger(afterRow)||afterRow<0||!Number.isSafeInteger(requestedLimit)||requestedLimit<1||requestedLimit>200) throw new ApiError("validation","afterRow must be non-negative and limit must be between 1 and 200");
      const found=await d.query("SELECT id,status,row_count,accepted_count,rejected_count,source_digest,target_workspace_id,created_at FROM saas_import_jobs WHERE tenant_id=$1 AND id=$2",[c.tenantId,jobId]);
      const job=found.rows[0];
      if(!job) throw new ApiError("not_found","Import job not found");
      const [counts,rows]=await Promise.all([
        d.query("SELECT status,count(*)::int AS count FROM saas_import_job_rows WHERE tenant_id=$1 AND import_job_id=$2 GROUP BY status",[c.tenantId,jobId]),
        d.query("SELECT row_number,source_row_digest,status,lead_id,error_code,attempt_count,first_started_at,last_attempt_at,completed_at,updated_at FROM saas_import_job_rows WHERE tenant_id=$1 AND import_job_id=$2 AND row_number>$3 ORDER BY row_number LIMIT $4",[c.tenantId,jobId,afterRow,requestedLimit])
      ]);
      const countByStatus=new Map<string,number>(counts.rows.map(row=>[String(row.status),Number(row.count)] as const));
      const [allOutcomeRows, snapshotLeads] = await Promise.all([
        d.query("SELECT row_number,status,lead_id FROM saas_import_job_rows WHERE tenant_id=$1 AND import_job_id=$2 ORDER BY row_number",[c.tenantId,jobId]),
        runWithWorkspace(String(job.target_workspace_id),()=>getServerStore().api.leads.list(),{userId:c.userId,role:"admin",tenantId:c.tenantId,tenantRole:c.tenantRole})
      ]);
      const snapshotReconciliation=reconcileImportSnapshot({
        rows:allOutcomeRows.rows.map(row=>({
          rowNumber:Number(row.row_number),
          status:String(row.status) as "processing"|"created"|"replayed"|"rejected"|"failed",
          leadId:row.lead_id==null?null:String(row.lead_id),
          expectedLeadId:"imp-"+createHash("sha256").update(`${jobId}:${Number(row.row_number)-1}`).digest("hex").slice(0,32)
        })),
        snapshotLeadIds:new Set(snapshotLeads.map(lead=>lead.id))
      });
      const summary=summarizeImportRowOutcomes({
        expectedRows:Number(job.row_count),
        processing:countByStatus.get("processing")??0,
        created:countByStatus.get("created")??0,
        replayed:countByStatus.get("replayed")??0,
        rejected:countByStatus.get("rejected")??0,
        failed:countByStatus.get("failed")??0
      });
      return Response.json({job,summary,snapshotReconciliation,rows:rows.rows,nextAfterRow:rows.rows.length===requestedLimit?Number(rows.rows[rows.rows.length-1]?.row_number):null});
    }
    if (c.tenantRole !== "tenant_admin") return Response.json({runs:[],importJobs:[]});
    const [r,i] = await Promise.all([
      d.query("SELECT id,status,template_id,template_version,configuration,failure_code,started_at,completed_at,created_at FROM saas_onboarding_runs WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 100",[c.tenantId]),
      d.query("SELECT id,onboarding_run_id,source_format,target_workspace_id,status,row_count,accepted_count,rejected_count,mapping,validation_report,source_digest,created_at FROM saas_import_jobs WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 100",[c.tenantId])
    ]);
    return Response.json({runs:r.rows,importJobs:i.rows});
  }
  if (block === "commercial") {
    const projection = commercialReadProjection(c.tenantRole);
    const empty: Q = { rows: [], rowCount: 0 };
    const [docs,accepts,terms,payments,retries,refunds,cancellations,invoices] = await Promise.all([
      d.query("SELECT id,kind,version,content_sha256,effective_at,published_at FROM saas_legal_document_versions WHERE published_at IS NOT NULL AND effective_at<=now() ORDER BY kind,version DESC"),
      projection.acceptanceActorOnly
        ? d.query("SELECT id,document_version_id,accepted_sha256,accepted_at FROM saas_tenant_legal_acceptances WHERE tenant_id=$1 AND accepted_by=$2 ORDER BY accepted_at DESC",[c.tenantId,c.userId])
        : d.query("SELECT id,document_version_id,accepted_sha256,accepted_at FROM saas_tenant_legal_acceptances WHERE tenant_id=$1 ORDER BY accepted_at DESC",[c.tenantId]),
      d.query("SELECT id,version,terms_sha256,effective_at,published_at FROM saas_commercial_terms_versions WHERE published_at IS NOT NULL AND effective_at<=now() ORDER BY version DESC"),
      projection.includeFinancialRecords ? d.query("SELECT id,subscription_id,provider,idempotency_key,status,amount_minor,currency,failure_code,attempted_at FROM saas_payment_attempts WHERE tenant_id=$1 ORDER BY attempted_at DESC LIMIT 200",[c.tenantId]) : Promise.resolve(empty),
      projection.includeFinancialRecords ? d.query("SELECT subscription_id,status,retry_count,next_retry_at,grace_period_ends_at,restricted_at,updated_at FROM saas_payment_retry_state WHERE tenant_id=$1 ORDER BY updated_at DESC LIMIT 200",[c.tenantId]) : Promise.resolve(empty),
      projection.includeFinancialRecords ? d.query("SELECT id,payment_attempt_id,customer_type,contract_ref,amount_minor,currency,reason,status,decided_by,decided_at,created_at FROM saas_refund_requests WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 200",[c.tenantId]) : Promise.resolve(empty),
      projection.includeFinancialRecords ? d.query("SELECT id,subscription_id,requested_at,effective_at,access_until,export_window_ends_at,status FROM saas_subscription_cancellations WHERE tenant_id=$1 ORDER BY requested_at DESC LIMIT 200",[c.tenantId]) : Promise.resolve(empty),
      projection.includeFinancialRecords ? d.query("SELECT id,invoice_number,customer_type,customer_reference,amount_minor,currency,purpose,status,issued_at,paid_at,created_at FROM saas_commercial_invoices WHERE tenant_id=$1 ORDER BY created_at DESC LIMIT 200",[c.tenantId]) : Promise.resolve(empty)
    ]);
    return Response.json({legalDocuments:docs.rows,acceptances:accepts.rows,commercialTerms:terms.rows,paymentAttempts:payments.rows,paymentRetryStates:retries.rows,refundRequests:refunds.rows,cancellations:cancellations.rows,invoices:invoices.rows});
  }
  throw new ApiError("not_found","Unknown product block");
}

async function patchAiBlock(input: Record<string, unknown>): Promise<Response> {
  const c=ctx(), d=db();
  const assistantId=uuid(input.assistantId,"assistantId");
  const action=str(input.action,"action",40);
  if(action==="create_version") {
    const definitionInput=obj(input.definition);
    const mode=definitionInput.modelMode==="manual"?"manual":definitionInput.modelMode==="auto"?"auto":null;
    if(!mode) throw new ApiError("validation","modelMode must be auto or manual");
    const manual=definitionInput.manualModel==null?null:obj(definitionInput.manualModel);
    if(!Array.isArray(definitionInput.taskRules)) throw new ApiError("validation","taskRules must be an array");
    const rules=definitionInput.taskRules.map((value,index)=>{
      const rule=obj(value);
      const task=str(rule.task,`taskRules[${index}].task`,40);
      const parsed:Record<string,unknown>={task};
      if(rule.provider!==undefined) parsed.provider=str(rule.provider,`taskRules[${index}].provider`,80);
      if(rule.model!==undefined) parsed.model=str(rule.model,`taskRules[${index}].model`,160);
      if(rule.quality!==undefined) {
        const quality=str(rule.quality,`taskRules[${index}].quality`,20);
        if(!["economy","balanced","quality"].includes(quality)) throw new ApiError("validation",`Invalid task quality at taskRules[${index}]`);
        parsed.quality=quality;
      }
      if(rule.maxCostMinor!==undefined) {
        if(typeof rule.maxCostMinor!=="number"||!Number.isSafeInteger(rule.maxCostMinor)||rule.maxCostMinor<0) throw new ApiError("validation",`Invalid maxCostMinor at taskRules[${index}]`);
        parsed.maxCostMinor=rule.maxCostMinor;
      }
      return parsed;
    });
    const sources=Array.isArray(definitionInput.knowledgeSourceIds)?definitionInput.knowledgeSourceIds.map(x=>uuid(x,"knowledgeSourceId")):[];
    const permissions=Array.isArray(definitionInput.crmPermissions)?definitionInput.crmPermissions.map(x=>str(x,"crmPermission",120)):[];
    const limits=obj(definitionInput.assistantLimits??{});
    const owner=await d.query("SELECT owner_user_id,status FROM saas_assistants WHERE tenant_id=$1 AND id=$2",[c.tenantId,assistantId]);
    if(!owner.rows[0]) throw new ApiError("not_found","Assistant not found");
    if(c.tenantRole!=="tenant_admin" && String(owner.rows[0].owner_user_id)!==c.userId) throw new ApiError("forbidden","Only the assistant owner or Tenant administrator may create a version");
    const version=Number(definitionInput.version);
    if(!Number.isSafeInteger(version)||version<1) throw new ApiError("validation","A positive version is required");
    const instruction=typeof definitionInput.instruction==="string"?definitionInput.instruction:"";
    if(instruction.length>12000) throw new ApiError("validation","Assistant instruction exceeds 12000 characters");
    const definition={id:assistantId,name:str(definitionInput.name,"name",120),instruction,modelMode:mode,manualModel:manual?{provider:str(manual.provider,"provider",80),model:str(manual.model,"model",160)}:null,taskRules:rules,knowledgeSourceIds:sources,crmPermissions:permissions,assistantLimits:limits,version};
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
      await tx.query("INSERT INTO saas_assistant_versions(tenant_id,assistant_id,version,model_mode,manual_provider,manual_model,system_instruction,task_rules,knowledge_source_ids,crm_permissions,assistant_limits,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10::jsonb,$11::jsonb,$12)",[c.tenantId,assistantId,version,mode,definition.manualModel?.provider??null,definition.manualModel?.model??null,instruction,j(rules),j(sources),j(permissions),j(limits),c.userId]);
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
    const sourceId=uuid(input.sourceId,"sourceId");
    const saved=await d.transaction(async tx=>{
      const current=await tx.query("SELECT id,status FROM saas_knowledge_sources WHERE tenant_id=$1 AND id=$2 FOR UPDATE",[c.tenantId,sourceId]);
      if(!current.rows[0]) throw new ApiError("not_found","Knowledge source not found");
      if(action==="disable_knowledge_source") {
        await tx.query("UPDATE saas_knowledge_sources SET status='disabled',version=version+1 WHERE tenant_id=$1 AND id=$2",[c.tenantId,sourceId]);
        return {id:sourceId,status:"disabled"};
      }
      const users=input.allowedUserIds==null?null:Array.isArray(input.allowedUserIds)?input.allowedUserIds.map(x=>str(x,"allowedUserId",160)):undefined;
      const assistants=input.allowedAssistantIds==null?null:Array.isArray(input.allowedAssistantIds)?input.allowedAssistantIds.map(x=>uuid(x,"allowedAssistantId")):undefined;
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

async function executeImportUnlocked(input: Record<string, unknown>, c: ReturnType<typeof ctx>, d: Db, csvSource?: { records: Record<string, unknown>[]; digest: string }): Promise<Response> {
  if(c.tenantRole!=="tenant_admin") throw new ApiError("forbidden","Only Tenant administrators may execute CRM imports");
  const jobId=uuid(input.importJobId,"importJobId");
  if(!csvSource && (!Array.isArray(input.records)||input.records.length>2000)) throw new ApiError("validation","Import records must be an array of at most 2000 rows");
  const records=csvSource ? csvSource.records : (input.records as unknown[]).map((value,index)=>{
    const row=obj(value);
    if(Object.values(row).some(v=>v!==null&&typeof v==="object")) throw new ApiError("validation",`Import row ${index+1} contains a non-scalar value`);
    return row;
  });
  const digest=csvSource?.digest ?? createHash("sha256").update(JSON.stringify(records)).digest("hex");
  const job=await d.transaction(async tx=>{
    const found=await tx.query("SELECT id,status,target_workspace_id,row_count,mapping,source_digest FROM saas_import_jobs WHERE tenant_id=$1 AND id=$2 FOR UPDATE",[c.tenantId,jobId]);
    const row=found.rows[0];
    if(!row) throw new ApiError("not_found","Import job not found");
    if(Number(row.row_count)!==records.length||String(row.source_digest)!==digest) throw new ApiError("conflict","Import row count or SHA-256 digest does not match the registered source");
    if(row.status==="completed") return {replayed:true as const};
    let currentStatus=String(row.status);
    if(currentStatus==="running") {
      // The caller holds the job-scoped PostgreSQL session advisory lock.
      // Acquiring it proves no previous executor still owns the job.
      await tx.query("UPDATE saas_import_job_rows SET status='failed',error_code=COALESCE(error_code,'execution_interrupted'),completed_at=NULL,updated_at=now() WHERE tenant_id=$1 AND import_job_id=$2 AND status='processing'",[c.tenantId,jobId]);
      await tx.query("UPDATE saas_import_jobs SET status='failed' WHERE tenant_id=$1 AND id=$2 AND status='running'",[c.tenantId,jobId]);
      currentStatus="failed";
    }
    if(!["pending","validating","ready","failed"].includes(currentStatus)) throw new ApiError("conflict","Import job cannot be executed from its current state");
    const mappings=Array.isArray(row.mapping)?row.mapping as Array<{sourceField:string;targetField:string;required:boolean}>:[];
    const supported=new Set(["name","channel","stageId","funnelId","agentId","value","lastActivity","note","email","phone","telegramChatId","telegramUsername"]);
    if(mappings.some(mapping=>!supported.has(String(mapping.targetField).replace(/^leads\./,"")))) throw new ApiError("validation","Import mapping contains an unsupported CRM field");
    for(const required of ["name","channel","stageId","funnelId","agentId"]) {
      if(!mappings.some(mapping=>String(mapping.targetField).replace(/^leads\./,"")===required&&mapping.required)) throw new ApiError("validation",`Import mapping must include required field ${required}`);
    }
    const from=currentStatus as Parameters<typeof canTransitionImport>[0];
    if(from==="pending"||from==="failed") {
      if(!canTransitionImport(from,"validating")) throw new ApiError("conflict","Import cannot enter validation");
      await tx.query("UPDATE saas_import_jobs SET status='validating' WHERE tenant_id=$1 AND id=$2",[c.tenantId,jobId]);
    }
    const validationFrom=(from==="pending"||from==="failed")?"validating":from;
    if(validationFrom==="validating") {
      if(!canTransitionImport("validating","ready")) throw new ApiError("conflict","Import cannot become ready");
      await tx.query("UPDATE saas_import_jobs SET status='ready' WHERE tenant_id=$1 AND id=$2",[c.tenantId,jobId]);
    }
    if(!canTransitionImport("ready","running")) throw new ApiError("conflict","Import cannot start");
    await tx.query("UPDATE saas_import_jobs SET status='running' WHERE tenant_id=$1 AND id=$2",[c.tenantId,jobId]);
    return {target_workspace_id:row.target_workspace_id,mapping:mappings,replayed:false as const};
  });
  if(job.replayed===true) return Response.json({importJobId:jobId,status:"completed",idempotentReplay:true});
  const targetWorkspaceId=String(job.target_workspace_id);
  const approved=await d.query("SELECT 1 FROM saas_tenant_workspaces tw INNER JOIN saas_tenants t ON t.id=tw.tenant_id WHERE tw.tenant_id=$1 AND tw.workspace_id=$2 AND tw.mapping_state='approved' AND t.status='active'",[c.tenantId,targetWorkspaceId]);
  if(!approved.rows[0]) {
    await d.query("UPDATE saas_import_jobs SET status='failed',validation_report=$3::jsonb WHERE tenant_id=$1 AND id=$2",[c.tenantId,jobId,j({errors:["target_workspace_not_approved"]})]);
    throw new ApiError("conflict","Import target Workspace is not approved and active");
  }
  const mappings=job.mapping as Array<{sourceField:string;targetField:string;required:boolean}>;
  try {
    const result=await runWithWorkspace(targetWorkspaceId,async()=>{
      const store=getServerStore().api;
      const [existing,stages,funnels,agents]=await Promise.all([store.leads.list(),store.reference.stages(),store.reference.funnels(),store.agents.list()]);
      const existingIds=new Set(existing.map(item=>item.id));
      const stageIds=new Set(stages.map(item=>item.id));
      const funnelIds=new Set(funnels.map(item=>item.id));
      const agentIds=new Set(agents.map(item=>item.id));
      const errors:Array<{row:number;code:string}>=[];
      let createdCount=0,replayedCount=0,rejectedCount=0;
      for(let index=0;index<records.length;index++){
        const source=records[index]!;
        const rowNumber=index+1;
        const rowDigest=createHash("sha256").update(JSON.stringify(source)).digest("hex");
        const leadId="imp-"+createHash("sha256").update(`${jobId}:${index}`).digest("hex").slice(0,32);
        const mapped:Record<string,unknown>={};
        let rowError:string|null=null;
        for(const mapping of mappings){
          const field=String(mapping.targetField).replace(/^leads\./,"");
          const value=source[mapping.sourceField];
          if(value==null||value===""){if(mapping.required){rowError="required_field_missing";break;}continue;}
          mapped[field]=value;
        }
        if(!rowError){
          const name=typeof mapped.name==="string"?mapped.name.trim():"";
          const channel=typeof mapped.channel==="string"?mapped.channel.trim():"";
          const stageId=typeof mapped.stageId==="string"?mapped.stageId.trim():"";
          const funnelId=typeof mapped.funnelId==="string"?mapped.funnelId.trim():"";
          const agentId=typeof mapped.agentId==="string"?mapped.agentId.trim():"";
          if(!name||!channel||!stageIds.has(stageId)||!funnelIds.has(funnelId)||!agentIds.has(agentId)) rowError="crm_reference_or_name_invalid";
          if(!rowError&&mapped.value!==undefined){
            const numeric=typeof mapped.value==="number"?mapped.value:Number(mapped.value);
            if(!Number.isFinite(numeric)) rowError="lead_value_invalid";
            else mapped.value=numeric;
          }
        }
        const parsed=!rowError?leadSchema.safeParse({id:leadId,name:String(mapped.name??"").trim(),channel:String(mapped.channel??"").trim(),stageId:String(mapped.stageId??"").trim(),funnelId:String(mapped.funnelId??"").trim(),agentId:String(mapped.agentId??"").trim(),events:[],...mapped}):null;
        if(!rowError&&parsed&&!parsed.success) rowError="lead_schema_invalid";
        const parsedLead=parsed&&parsed.success?parsed.data:null;
        if(rowError){
          const outcome=await d.transaction(async tx=>{
            const prior=await tx.query("SELECT source_row_digest,status,lead_id FROM saas_import_job_rows WHERE tenant_id=$1 AND import_job_id=$2 AND row_number=$3 FOR UPDATE",[c.tenantId,jobId,rowNumber]);
            const saved=prior.rows[0];
            if(saved&&String(saved.source_row_digest)!==rowDigest) throw new ApiError("conflict",`Import row ${rowNumber} source digest changed`);
            if(saved&&["created","replayed"].includes(String(saved.status))&&(!existingIds.has(leadId)||String(saved.lead_id??"")!==leadId)) throw new ApiError("conflict",`Import row ${rowNumber} terminal success does not match the CRM snapshot`);
            if(saved&&saved.status==="rejected"&&existingIds.has(leadId)) throw new ApiError("conflict",`Import row ${rowNumber} is rejected but its reserved CRM lead exists`);
            if(saved&&["created","replayed","rejected"].includes(String(saved.status))) return String(saved.status);
            if(saved&&saved.lead_id!=null) throw new ApiError("conflict",`Import row ${rowNumber} has a reserved lead and cannot be rejected`);
            if(saved&&saved.status==="failed") await tx.query("UPDATE saas_import_job_rows SET status='processing',attempt_count=attempt_count+1,last_attempt_at=now(),error_code=NULL,completed_at=NULL,updated_at=now() WHERE tenant_id=$1 AND import_job_id=$2 AND row_number=$3",[c.tenantId,jobId,rowNumber]);
            else if(!saved) await tx.query("INSERT INTO saas_import_job_rows(tenant_id,import_job_id,row_number,source_row_digest,status,error_code,completed_at) VALUES($1,$2,$3,$4,'processing',$5,NULL)",[c.tenantId,jobId,rowNumber,rowDigest,rowError]);
            await tx.query("UPDATE saas_import_job_rows SET status='rejected',error_code=$4,completed_at=now(),updated_at=now() WHERE tenant_id=$1 AND import_job_id=$2 AND row_number=$3",[c.tenantId,jobId,rowNumber,rowError]);
            return "rejected";
          });
          if(outcome==="rejected"){rejectedCount++;errors.push({row:rowNumber,code:rowError});}
          else if(outcome==="created"||outcome==="replayed") replayedCount++;
          continue;
        }
        const reservation=await d.transaction(async tx=>{
          const prior=await tx.query("SELECT source_row_digest,status,lead_id FROM saas_import_job_rows WHERE tenant_id=$1 AND import_job_id=$2 AND row_number=$3 FOR UPDATE",[c.tenantId,jobId,rowNumber]);
          const saved=prior.rows[0];
          if(saved&&String(saved.source_row_digest)!==rowDigest) throw new ApiError("conflict",`Import row ${rowNumber} source digest changed`);
          if(saved){
            const recovery=resolveImportRowRecovery({
              storedStatus:String(saved.status) as "processing"|"created"|"replayed"|"rejected"|"failed",
              storedSourceRowDigest:String(saved.source_row_digest),
              incomingSourceRowDigest:rowDigest,
              leadExists:existingIds.has(leadId),
              reservedLeadIdMatches:String(saved.lead_id??"")===leadId
            });
            if(recovery==="conflict") throw new ApiError("conflict",`Import row ${rowNumber} cannot be safely recovered`);
            if(recovery==="already_created"||recovery==="already_replayed"||recovery==="already_rejected") return {action:recovery==="already_created"?"created":recovery==="already_replayed"?"replayed":"rejected",leadId:saved.lead_id==null?null:String(saved.lead_id)};
            if(recovery==="reconcile_created"){
              await tx.query("UPDATE saas_import_job_rows SET status='created',error_code=NULL,completed_at=now(),last_attempt_at=now(),updated_at=now() WHERE tenant_id=$1 AND import_job_id=$2 AND row_number=$3",[c.tenantId,jobId,rowNumber]);
              return {action:"created",leadId};
            }
            if(saved.status==="failed"||saved.status==="processing") await tx.query("UPDATE saas_import_job_rows SET status='processing',attempt_count=attempt_count+1,last_attempt_at=now(),error_code=NULL,completed_at=NULL,lead_id=$4,updated_at=now() WHERE tenant_id=$1 AND import_job_id=$2 AND row_number=$3",[c.tenantId,jobId,rowNumber,leadId]);
          } else {
            if(existingIds.has(leadId)) throw new ApiError("conflict",`Import row ${rowNumber} lead exists without durable reservation`);
            await tx.query("INSERT INTO saas_import_job_rows(tenant_id,import_job_id,row_number,source_row_digest,status,lead_id) VALUES($1,$2,$3,$4,'processing',$5)",[c.tenantId,jobId,rowNumber,rowDigest,leadId]);
          }
          return {action:"write",leadId};
        });
        if(reservation.action==="created"||reservation.action==="replayed"){replayedCount++;continue;}
        if(reservation.action==="rejected"){rejectedCount++;continue;}
        if(existingIds.has(leadId)){
          await d.transaction(async tx=>{await tx.query("UPDATE saas_import_job_rows SET status='created',error_code=NULL,completed_at=now(),updated_at=now() WHERE tenant_id=$1 AND import_job_id=$2 AND row_number=$3 AND status='processing' AND lead_id=$4",[c.tenantId,jobId,rowNumber,leadId]);});
          replayedCount++;
          continue;
        }
        if(!parsedLead) throw new ApiError("validation",`Import row ${rowNumber} did not produce a valid CRM Lead`);
        await store.leads.createMany([parsedLead]);
        const snapshotDriver=getServerStore().driver as ReturnType<typeof getServerStore>["driver"] & { flush?: () => Promise<void> };
        if(typeof snapshotDriver.flush!=="function") throw new ApiError("unavailable","CRM snapshot durability confirmation is unavailable");
        await snapshotDriver.flush();
        existingIds.add(leadId);
        await d.transaction(async tx=>{
          const updated=await tx.query("UPDATE saas_import_job_rows SET status='created',error_code=NULL,completed_at=now(),updated_at=now() WHERE tenant_id=$1 AND import_job_id=$2 AND row_number=$3 AND status='processing' AND lead_id=$4 RETURNING row_number",[c.tenantId,jobId,rowNumber,leadId]);
          if(!updated.rows[0]) throw new ApiError("conflict",`Import row ${rowNumber} reservation changed before completion`);
        });
        createdCount++;
      }
      return {acceptedCount:records.length-rejectedCount,rejectedCount,errors,createdCount,replayedCount};
    },{userId:c.userId,role:"admin",tenantId:c.tenantId,tenantRole:c.tenantRole});
    const report={recordsDigest:digest,errors:result.errors.slice(0,200),createdCount:result.createdCount,replayedRows:result.replayedCount};
    const saved=await d.transaction(async tx=>{
      const locked=await tx.query("SELECT row_count,status FROM saas_import_jobs WHERE tenant_id=$1 AND id=$2 FOR UPDATE",[c.tenantId,jobId]);
      if(!locked.rows[0]||locked.rows[0].status!=="running") throw new ApiError("conflict","Import job state changed before completion");
      const grouped=await tx.query("SELECT status,count(*)::int AS count FROM saas_import_job_rows WHERE tenant_id=$1 AND import_job_id=$2 GROUP BY status",[c.tenantId,jobId]);
      const byStatus=new Map<string,number>(grouped.rows.map(row=>[String(row.status),Number(row.count)] as const));
      const summary=summarizeImportRowOutcomes({
        expectedRows:Number(locked.rows[0].row_count),
        processing:byStatus.get("processing")??0,
        created:byStatus.get("created")??0,
        replayed:byStatus.get("replayed")??0,
        rejected:byStatus.get("rejected")??0,
        failed:byStatus.get("failed")??0
      });
      if(!summary.terminal||!summary.consistent) throw new ApiError("conflict","Import cannot complete: durable row outcomes are incomplete or non-terminal");
      const finalReport={...report,rowOutcomeSummary:summary};
      const updated=await tx.query("UPDATE saas_import_jobs SET status='completed',accepted_count=$3,rejected_count=$4,validation_report=$5::jsonb WHERE tenant_id=$1 AND id=$2 AND status='running' RETURNING id,status,accepted_count,rejected_count,validation_report",[c.tenantId,jobId,summary.accepted,summary.rejected,j(finalReport)]);
      if(!updated.rows[0]) throw new ApiError("conflict","Import job state changed before completion");
      return {job:updated.rows[0],summary};
    });
    return Response.json({...saved.job,executionEnabled:true,sourceDigest:digest,rowOutcomesPersisted:true,rowOutcomeSummary:saved.summary});
  } catch(error) {
    try {
      await d.transaction(async tx=>{
        await tx.query("UPDATE saas_import_job_rows SET status='failed',error_code=COALESCE(error_code,'import_execution_failed'),completed_at=NULL,updated_at=now() WHERE tenant_id=$1 AND import_job_id=$2 AND status='processing'",[c.tenantId,jobId]);
        await tx.query("UPDATE saas_import_jobs SET status='failed',validation_report=$3::jsonb WHERE tenant_id=$1 AND id=$2 AND status='running'",[c.tenantId,jobId,j({error:error instanceof Error?error.message.slice(0,300):"import_failed",recordsDigest:digest})]);
      });
    } catch(persistError) {
      // Preserve the execution failure as the primary error. A later executor can
      // reconcile a still-running job after acquiring the job-scoped advisory lock.
      console.error("[saas-import] failed to persist interrupted execution state",{
        tenantId:c.tenantId,
        importJobId:jobId,
        executionError:error instanceof Error?error.message:"import_failed",
        persistenceError:persistError instanceof Error?persistError.message:"failure_state_persistence_failed"
      });
    }
    throw error;
  }
}


/** Session advisory lock spans the CRM snapshot write; PostgreSQL releases it on connection loss. */
async function executeImport(input: Record<string, unknown>, c: ReturnType<typeof ctx>, d: Db, csvSource?: { records: Record<string, unknown>[]; digest: string }): Promise<Response> {
  const jobId=uuid(input.importJobId,"importJobId");
  const lock=await d.connect();
  const lockKey="saas-import:"+c.tenantId+":"+jobId;
  let lockAcquired=false;
  try {
    const acquired=await lock.query("SELECT pg_try_advisory_lock(hashtextextended($1, 0)) AS acquired",[lockKey]);
    if(acquired.rows[0]?.acquired!==true) throw new ApiError("conflict","Import job is currently owned by another executor");
    lockAcquired=true;
    return await executeImportUnlocked(input,c,d,csvSource);
  } finally {
    let releaseError: Error | undefined;
    if(lockAcquired) {
      try {
        const unlocked=await lock.query("SELECT pg_advisory_unlock(hashtextextended($1, 0)) AS unlocked",[lockKey]);
        if(unlocked.rows[0]?.unlocked!==true) {
          // A false unlock result is not proof that the pooled session is safe to reuse.
          // Discard it so PostgreSQL releases any session-level lock on disconnect.
          releaseError=new Error("advisory lock ownership could not be confirmed during release");
          console.warn("[saas-import] advisory lock was not held at release time");
        }
      } catch(error) {
        // Never return a possibly lock-owning backend to the pool. Releasing with
        // an error makes pg-pool discard that session; PostgreSQL then drops its
        // session advisory locks instead of leaking ownership into a reused client.
        releaseError=error instanceof Error?error:new Error("advisory lock release failed");
        console.warn("[saas-import] advisory lock connection ended before explicit unlock",releaseError.message);
      }
    }
    lock.release(releaseError);
  }
}

async function postBlock(block: string, input: Record<string, unknown>): Promise<Response> {
  const c=ctx(), d=db();
  if (block === "ai") {
    if(input.action==="index_knowledge_document") {
      if(c.tenantRole!=="tenant_admin") throw new ApiError("forbidden","Only Tenant administrators may index knowledge documents");
      const sourceId=uuid(input.sourceId,"sourceId"), documentKey=str(input.documentKey,"documentKey",240);
      const storageRef=str(input.storageRef,"storageRef",200), digest=str(input.contentSha256,"contentSha256",64).toLowerCase();
      if(!/^[a-f0-9]{64}$/.test(digest)) throw new ApiError("validation","contentSha256 must be SHA-256");
      const bytes=getServerStore().driver.getBlob(storageRef);
      if(!bytes) throw new ApiError("not_found","Knowledge blob was not found in the current Workspace");
      const actual=createHash("sha256").update(bytes).digest("hex");
      if(actual!==digest) throw new ApiError("conflict","Knowledge blob digest does not match");
      if(!attachmentTextOf(documentKey,undefined,bytes)) throw new ApiError("validation","Knowledge document has no extractable text");
      const saved=await d.transaction(async tx=>{
        const source=await tx.query("SELECT id,source_kind,status FROM saas_knowledge_sources WHERE tenant_id=$1 AND id=$2 FOR UPDATE",[c.tenantId,sourceId]);
        if(!source.rows[0]) throw new ApiError("not_found","Knowledge source not found");
        if(!["file","document"].includes(String(source.rows[0].source_kind))||source.rows[0].status==="disabled") throw new ApiError("conflict","Only enabled file/document sources can receive indexed documents");
        const latest=await tx.query("SELECT version,content_sha256 FROM saas_knowledge_documents WHERE tenant_id=$1 AND source_id=$2 AND document_key=$3 ORDER BY version DESC LIMIT 1",[c.tenantId,sourceId,documentKey]);
        if(latest.rows[0]&&String(latest.rows[0].content_sha256)===digest) return {sourceId,documentKey,version:Number(latest.rows[0].version),status:"indexed",idempotent:true};
        const version=Number(latest.rows[0]?.version??0)+1;
        await tx.query("INSERT INTO saas_knowledge_documents(tenant_id,source_id,document_key,content_sha256,storage_ref,workspace_id,version,status,indexed_at) VALUES($1,$2,$3,$4,$5,$6,$7,'indexed',now())",[c.tenantId,sourceId,documentKey,digest,storageRef,c.workspaceId,version]);
        await tx.query("UPDATE saas_knowledge_sources SET status='active',version=version+1,last_synced_at=now() WHERE tenant_id=$1 AND id=$2",[c.tenantId,sourceId]);
        return {sourceId,documentKey,version,status:"indexed",idempotent:false};
      });
      return Response.json(saved,{status:201});
    }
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
      const allowedAssistantIds=input.allowedAssistantIds==null?null:Array.isArray(input.allowedAssistantIds)?input.allowedAssistantIds.map(x=>uuid(x,"allowedAssistantId")):undefined;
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
      return Response.json({id,status:"pending",version:1,ingestionEnabled:sourceKind==="file"||sourceKind==="document",remoteSyncEnabled:false},{status:201});
    }
    const code=str(input.code,"code",64), name=str(input.name,"name",120);
    const mode=input.modelMode === "manual" ? "manual" : input.modelMode === "auto" ? "auto" : null;
    if (!mode) throw new ApiError("validation","modelMode must be auto or manual");
    const manual=input.manualModel == null ? null : obj(input.manualModel);
    const rules=Array.isArray(input.taskRules)?input.taskRules:[];
    const sources=Array.isArray(input.knowledgeSourceIds)?input.knowledgeSourceIds.map(x=>uuid(x,"knowledgeSourceId")):[];
    const permissions=Array.isArray(input.crmPermissions)?input.crmPermissions.map(x=>str(x,"crmPermission",120)):[];
    const limits=obj(input.assistantLimits??{}), id=randomUUID();
    const instruction=typeof input.instruction==="string"?input.instruction:"";
    if(instruction.length>12000) throw new ApiError("validation","Assistant instruction exceeds 12000 characters");
    const definition={id,name,instruction,modelMode:mode,manualModel:manual?{provider:str(manual.provider,"provider",80),model:str(manual.model,"model",160)}:null,taskRules:rules,knowledgeSourceIds:sources,crmPermissions:permissions,assistantLimits:limits,version:1};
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
      await tx.query("INSERT INTO saas_assistant_versions(tenant_id,assistant_id,version,model_mode,manual_provider,manual_model,system_instruction,task_rules,knowledge_source_ids,crm_permissions,assistant_limits,created_by) VALUES($1,$2,1,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9::jsonb,$10::jsonb,$11)",[c.tenantId,id,mode,manual?definition.manualModel?.provider:null,manual?definition.manualModel?.model:null,instruction,j(rules),j(sources),j(permissions),j(limits),c.userId]);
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
  if (block === "support" && input.action==="subscribe_notifications") {
    const channel=str(input.channel??"in_app","channel",20);
    if(channel!=="in_app") throw new ApiError("validation","Only in-app notification subscriptions are currently supported");
    const allowed=new Set(["ticket.created","ticket.status_changed","ticket.comment_added","ticket.assigned","ticket.priority_changed","ticket.first_response_recorded","incident.updated","sla.escalated"]);
    const eventTypes=Array.isArray(input.eventTypes)?input.eventTypes.map(value=>str(value,"eventType",80)):[];
    if(!eventTypes.length||eventTypes.some(value=>!allowed.has(value))) throw new ApiError("validation","Unsupported or empty notification event list");
    const saved=await d.query("INSERT INTO saas_support_notification_subscriptions(id,tenant_id,recipient_ref,channel,event_types,enabled) VALUES($1,$2,$3,'in_app',$4::jsonb,TRUE) ON CONFLICT(tenant_id,recipient_ref,channel) DO UPDATE SET event_types=EXCLUDED.event_types,enabled=TRUE RETURNING id,channel,event_types,enabled,created_at",[randomUUID(),c.tenantId,c.userId,j([...new Set(eventTypes)])]);
    return Response.json({...saved.rows[0],dispatchEnabled:false},{status:201});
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
  if(block==="onboarding" && input.action==="execute_import_xlsx") {
    if(c.tenantRole!=="tenant_admin") throw new ApiError("forbidden","Only Tenant administrators may execute CRM imports");
    const fileName=str(input.fileName,"fileName",160);
    if(!/\.xlsx$/i.test(fileName)) throw new ApiError("validation","Only .xlsx files are supported by this import action");
    const encoded=str(input.xlsxBase64,"xlsxBase64",Math.ceil(MAX_BYTES/3)*4+8);
    if(!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded)) throw new ApiError("validation","xlsxBase64 must be valid canonical base64");
    const bytes=Buffer.from(encoded,"base64");
    if(bytes.length===0||bytes.length>MAX_BYTES||bytes.toString("base64")!==encoded) throw new ApiError("validation","XLSX file must be non-empty and no larger than 5 MB");
    const parsedXlsx=await parseServerXlsx(bytes);
    return await executeImport({...input,records:parsedXlsx.records},c,d,parsedXlsx);
  }
  if(block==="onboarding" && input.action==="execute_import_csv") {
    if(c.tenantRole!=="tenant_admin") throw new ApiError("forbidden","Only Tenant administrators may execute CRM imports");
    const fileName=str(input.fileName,"fileName",160);
    if(!/\.csv$/i.test(fileName)) throw new ApiError("validation","Only .csv files are supported by this import action");
    const encoded=str(input.csvBase64,"csvBase64",Math.ceil(MAX_BYTES/3)*4+8);
    if(!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded)) throw new ApiError("validation","csvBase64 must be valid canonical base64");
    const bytes=Buffer.from(encoded,"base64");
    if(bytes.length===0||bytes.length>MAX_BYTES||bytes.toString("base64")!==encoded) throw new ApiError("validation","CSV file must be non-empty and no larger than 5 MB");
    const parsedCsv=parseServerCsv(bytes);
    return await executeImport({...input,records:parsedCsv.records},c,d,parsedCsv);
  }
  if(block==="onboarding" && input.action==="execute_import") return await executeImport(input,c,d);
  if (block === "onboarding") {
    if(input.action==="provision_workspace") {
      if(c.tenantRole!=="tenant_admin") throw new ApiError("forbidden","Only Tenant administrators may provision a Workspace");
      const onboardingRunId=uuid(input.onboardingRunId,"onboardingRunId");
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
      if(c.tenantRole!=="tenant_admin") throw new ApiError("forbidden","Only Tenant administrators may create onboarding runs");
      const id=randomUUID(), templateId=typeof input.templateId==="string"?input.templateId:null, config=obj(input.configuration??{});
      const version=templateId?Number(input.templateVersion):null;
      if(templateId && (!Number.isSafeInteger(version)||version!<1)) throw new ApiError("validation","A valid templateVersion is required");
      await d.query("INSERT INTO saas_onboarding_runs(id,tenant_id,status,template_id,template_version,configuration,created_by) VALUES($1,$2,'draft',$3,$4,$5::jsonb,$6)",[id,c.tenantId,templateId,version,j(config),c.userId]);
      return Response.json({id,status:"draft"},{status:201});
    }
    if(input.action==="create_import"){
      if(c.tenantRole!=="tenant_admin") throw new ApiError("forbidden","Only Tenant administrators may create import jobs");
      const format=String(input.sourceFormat), target=str(input.targetWorkspaceId,"targetWorkspaceId",64), rows=Number(input.rows??0);
      if(!["csv","json","xlsx","crm_export"].includes(format)) throw new ApiError("validation","Unsupported import format");
      const mappings=Array.isArray(input.mappings)?input.mappings.map((value)=>{ const mapping=obj(value); if(typeof mapping.required!=="boolean") throw new ApiError("validation","Mapping required flag must be boolean"); return {sourceField:str(mapping.sourceField,"sourceField",160),targetField:str(mapping.targetField,"targetField",120),required:mapping.required}; }):[];
      const errors=validateImportPlan({tenantId:c.tenantId,sourceFormat:format as "csv"|"json"|"xlsx"|"crm_export",mappings,rows,targetWorkspaceId:target,validationErrors:[]});
      if(errors.length) throw new ApiError("validation", "Invalid import plan: " + errors.join(", "));
      const digest=str(input.sourceDigest,"sourceDigest",64);
      if(!/^[a-f0-9]{64}$/.test(digest)) throw new ApiError("validation","sourceDigest must be SHA-256");
      const runId=input.onboardingRunId==null?null:uuid(input.onboardingRunId,"onboardingRunId"), id=randomUUID();
      await d.query("INSERT INTO saas_import_jobs(id,tenant_id,onboarding_run_id,source_format,target_workspace_id,status,row_count,mapping,source_digest,created_by) VALUES($1,$2,$3,$4,$5,'pending',$6,$7::jsonb,$8,$9)",[id,c.tenantId,runId,format,target,rows,j(mappings),digest,c.userId]);
      return Response.json({id,status:"pending",executionEnabled:false},{status:201});
    }
    throw new ApiError("validation","Unknown onboarding action");
  }
  if(block==="commercial" && input.action==="create_invoice_draft") {
    if(c.tenantRole!=="tenant_admin") throw new ApiError("forbidden","Only Tenant administrators may create commercial invoices");
    const customerType=str(input.customerType,"customerType",32);
    if(!["individual","sole_proprietor","company"].includes(customerType)) throw new ApiError("validation","Invalid customer type");
    const customerReference=input.customerReference==null?null:str(input.customerReference,"customerReference",240);
    if(customerType!=="individual"&&!customerReference) throw new ApiError("validation","Customer reference is required for business customers");
    const amountMinor=Number(input.amountMinor), currency=str(input.currency,"currency",3).toUpperCase(), purpose=str(input.purpose,"purpose",500);
    const idempotencyKey=str(input.idempotencyKey,"idempotencyKey",200);
    if(!Number.isSafeInteger(amountMinor)||amountMinor<0||!/^[A-Z]{3}$/.test(currency)) throw new ApiError("validation","Invalid invoice amount or currency");
    const legalVersionId=input.legalDocumentVersionId==null?null:uuid(input.legalDocumentVersionId,"legalDocumentVersionId");
    const saved=await d.transaction(async tx=>{
      if(legalVersionId) {
        const legal=await tx.query("SELECT id FROM saas_legal_document_versions WHERE id=$1 AND published_at IS NOT NULL AND effective_at<=now()",[legalVersionId]);
        if(!legal.rows[0]) throw new ApiError("validation","Legal document version is not published/effective");
      }
      const id=randomUUID(), invoiceNumber="DRAFT-"+id;
      await tx.query("INSERT INTO saas_commercial_invoices(id,tenant_id,invoice_number,customer_type,customer_reference,amount_minor,currency,purpose,status,idempotency_key,legal_document_version_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'draft',$9,$10) ON CONFLICT(tenant_id,idempotency_key) DO NOTHING",[id,c.tenantId,invoiceNumber,customerType,customerReference,amountMinor,currency,purpose,idempotencyKey,legalVersionId]);
      const existing=await tx.query("SELECT id,invoice_number,customer_type,customer_reference,amount_minor,currency,purpose,status,legal_document_version_id FROM saas_commercial_invoices WHERE tenant_id=$1 AND idempotency_key=$2",[c.tenantId,idempotencyKey]);
      const row=existing.rows[0];
      if(!row||String(row.customer_type)!==customerType||String(row.customer_reference??"")!==String(customerReference??"")||Number(row.amount_minor)!==amountMinor||String(row.currency)!==currency||String(row.purpose)!==purpose||String(row.legal_document_version_id??"")!==String(legalVersionId??"")) throw new ApiError("conflict","Idempotency key was already used with different invoice parameters");
      return row;
    });
    return Response.json({...saved,issuanceEnabled:false,fiscalizationEnabled:false},{status:201});
  }
  if(block==="commercial" && input.action==="create_cancellation_request") {
    if(c.tenantRole!=="tenant_admin") throw new ApiError("forbidden","Only Tenant administrators may request subscription cancellation");
    const subscriptionId=uuid(input.subscriptionId,"subscriptionId");
    const exportWindow=input.exportWindowEndsAt==null?null:new Date(str(input.exportWindowEndsAt,"exportWindowEndsAt",64));
    if(exportWindow&&!Number.isFinite(exportWindow.getTime())) throw new ApiError("validation","Invalid export window timestamp");
    const saved=await d.transaction(async tx=>{
      const subscription=await tx.query("SELECT id,status,period_end FROM saas_tenant_subscriptions WHERE tenant_id=$1 AND id=$2 FOR UPDATE",[c.tenantId,subscriptionId]);
      const row=subscription.rows[0];
      if(!row) throw new ApiError("not_found","Subscription not found");
      if(row.status!=="active"&&row.status!=="pending_change") throw new ApiError("conflict","Only active subscriptions can be scheduled for cancellation");
      const accessUntil=new Date(String(row.period_end));
      if(!Number.isFinite(accessUntil.getTime())||accessUntil.getTime()<=Date.now()) throw new ApiError("conflict","Subscription has no remaining paid access period");
      if(exportWindow&&exportWindow.getTime()<accessUntil.getTime()) throw new ApiError("validation","Export window must end at or after the paid access period");
      const existing=await tx.query("SELECT id,status FROM saas_subscription_cancellations WHERE tenant_id=$1 AND subscription_id=$2 AND status='scheduled' FOR UPDATE",[c.tenantId,subscriptionId]);
      if(existing.rows[0]) throw new ApiError("conflict","A scheduled cancellation already exists");
      const id=randomUUID();
      await tx.query("INSERT INTO saas_subscription_cancellations(id,tenant_id,subscription_id,requested_by,effective_at,access_until,export_window_ends_at,status) VALUES($1,$2,$3,$4,$5,$5,$6,'scheduled')",[id,c.tenantId,subscriptionId,c.userId,accessUntil,exportWindow]);
      return {id,subscriptionId,status:"scheduled",effectiveAt:accessUntil.toISOString(),accessUntil:accessUntil.toISOString(),exportWindowEndsAt:exportWindow?.toISOString()??null};
    });
    return Response.json(saved,{status:201});
  }
  if(block==="commercial" && input.action==="accept_commercial_terms") {
    if(c.tenantRole!=="tenant_admin") throw new ApiError("forbidden","Only Tenant administrators may accept Tenant commercial terms");
    const termsVersionId=uuid(input.termsVersionId,"termsVersionId"), digest=str(input.acceptedSha256,"acceptedSha256",64).toLowerCase();
    if(!/^[a-f0-9]{64}$/.test(digest)) throw new ApiError("validation","Invalid SHA-256 digest");
    const terms=await d.query("SELECT id,terms_sha256,effective_at,published_at FROM saas_commercial_terms_versions WHERE id=$1",[termsVersionId]);
    const row=terms.rows[0];
    if(!row||!row.published_at||new Date(String(row.effective_at)).getTime()>Date.now()||String(row.terms_sha256)!==digest) throw new ApiError("validation","Commercial terms are not current/published or digest does not match");
    const id=randomUUID();
    const inserted=await d.query("INSERT INTO saas_tenant_commercial_terms_acceptances(id,tenant_id,terms_version_id,accepted_by,accepted_sha256,accepted_at) VALUES($1,$2,$3,$4,$5,now()) ON CONFLICT(tenant_id,terms_version_id) DO NOTHING RETURNING id,accepted_by,accepted_at,accepted_sha256",[id,c.tenantId,termsVersionId,c.userId,digest]);
    if(inserted.rows[0]) {
      return Response.json({
        id:inserted.rows[0].id,
        accepted_at:inserted.rows[0].accepted_at,
        accepted_sha256:inserted.rows[0].accepted_sha256
      },{status:201});
    }
    const existing=await d.query("SELECT id,accepted_by,accepted_at,accepted_sha256 FROM saas_tenant_commercial_terms_acceptances WHERE tenant_id=$1 AND terms_version_id=$2",[c.tenantId,termsVersionId]);
    if(!existing.rows[0]) throw new ApiError("conflict","Commercial terms acceptance could not be confirmed; retry the request");
    if(String(existing.rows[0].accepted_by)!==c.userId) throw new ApiError("conflict","These Tenant commercial terms have already been accepted by another administrator");
    return Response.json({
      id:existing.rows[0].id,
      accepted_at:existing.rows[0].accepted_at,
      accepted_sha256:existing.rows[0].accepted_sha256
    },{status:200});
  }
  if(block==="commercial" && input.action==="create_payment_attempt") {
    if(c.tenantRole!=="tenant_admin") throw new ApiError("forbidden","Only Tenant administrators may register payment attempts");
    const provider=str(input.provider,"provider",120), idempotencyKey=str(input.idempotencyKey,"idempotencyKey",200);
    const subscriptionId=input.subscriptionId==null?null:uuid(input.subscriptionId,"subscriptionId");
    const amount=input.amountMinor==null?null:Number(input.amountMinor);
    const currency=input.currency==null?null:str(input.currency,"currency",3).toUpperCase();
    if(amount!==null&&(!Number.isSafeInteger(amount)||amount<0)) throw new ApiError("validation","amountMinor must be a non-negative integer");
    if(currency!==null&&!/^[A-Z]{3}$/.test(currency)) throw new ApiError("validation","currency must be an ISO 4217 code");
    const saved=await d.transaction(async tx=>{
      if(subscriptionId) {
        const subscription=await tx.query("SELECT id FROM saas_tenant_subscriptions WHERE tenant_id=$1 AND id=$2",[c.tenantId,subscriptionId]);
        if(!subscription.rows[0]) throw new ApiError("not_found","Subscription not found");
      }
      const id=randomUUID();
      await tx.query("INSERT INTO saas_payment_attempts(id,tenant_id,subscription_id,provider,idempotency_key,status,amount_minor,currency) VALUES($1,$2,$3,$4,$5,'pending',$6,$7) ON CONFLICT(tenant_id,idempotency_key) DO NOTHING",[id,c.tenantId,subscriptionId,provider,idempotencyKey,amount,currency]);
      const existing=await tx.query("SELECT id,subscription_id,provider,idempotency_key,status,amount_minor,currency FROM saas_payment_attempts WHERE tenant_id=$1 AND idempotency_key=$2",[c.tenantId,idempotencyKey]);
      const row=existing.rows[0];
      if(!row||String(row.provider)!==provider||String(row.subscription_id??"")!==String(subscriptionId??"")||Number(row.amount_minor??-1)!==Number(amount??-1)||String(row.currency??"")!==String(currency??"")) throw new ApiError("conflict","Idempotency key was already used with different payment parameters");
      return row;
    });
    return Response.json({...saved,executionEnabled:false},{status:201});
  }
  if(block==="commercial" && input.action==="create_refund_request") {
    if(c.tenantRole!=="tenant_admin") throw new ApiError("forbidden","Only Tenant administrators may request refunds");
    const paymentAttemptId=uuid(input.paymentAttemptId,"paymentAttemptId");
    const customerType=str(input.customerType,"customerType",32);
    if(!["individual","sole_proprietor","company"].includes(customerType)) throw new ApiError("validation","Invalid customer type");
    const contractRef=input.contractRef==null?null:str(input.contractRef,"contractRef",240);
    const amountMinor=Number(input.amountMinor), reason=str(input.reason,"reason",1000);
    if(!Number.isSafeInteger(amountMinor)||amountMinor<=0) throw new ApiError("validation","Refund amount must be a positive integer");
    const saved=await d.transaction(async tx=>{
      const payment=await tx.query("SELECT amount_minor,currency,status FROM saas_payment_attempts WHERE tenant_id=$1 AND id=$2 FOR UPDATE",[c.tenantId,paymentAttemptId]);
      const row=payment.rows[0];
      if(!row) throw new ApiError("not_found","Payment attempt not found");
      if(row.status!=="succeeded"||row.amount_minor==null||typeof row.currency!=="string"||! /^[A-Z]{3}$/.test(row.currency)) throw new ApiError("conflict","Refund requires a confirmed successful payment with a recorded amount and currency");
      const errors=validateRefundRequest({amountMinor,paidAmountMinor:Number(row.amount_minor),customerType:customerType as "individual"|"sole_proprietor"|"company",contractRef,reason});
      if(errors.length) throw new ApiError("validation","Invalid refund request: "+errors.join(", "));
      const reserved=await tx.query("SELECT COALESCE(SUM(amount_minor),0)::bigint AS amount_minor FROM saas_refund_requests WHERE tenant_id=$1 AND payment_attempt_id=$2 AND status<>'rejected'",[c.tenantId,paymentAttemptId]);
      if(Number(reserved.rows[0]?.amount_minor??0)+amountMinor>Number(row.amount_minor)) throw new ApiError("conflict","Total non-rejected refund requests cannot exceed the successful payment amount");
      const id=randomUUID();
      await tx.query("INSERT INTO saas_refund_requests(id,tenant_id,payment_attempt_id,customer_type,contract_ref,amount_minor,currency,reason,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'requested')",[id,c.tenantId,paymentAttemptId,customerType,contractRef,amountMinor,String(row.currency),reason]);
      return {id,status:"requested",paymentAttemptId,amountMinor,currency:String(row.currency)};
    });
    return Response.json(saved,{status:201});
  }
  if (block === "commercial" && input.action === "accept_legal_document") {
    if(c.tenantRole!=="tenant_admin") throw new ApiError("forbidden","Only Tenant administrators may accept Tenant legal documents");
    const documentId=uuid(input.documentVersionId,"documentVersionId"), digest=str(input.acceptedSha256,"acceptedSha256",64).toLowerCase();
    if(!/^[a-f0-9]{64}$/.test(digest)) throw new ApiError("validation","Invalid SHA-256 digest");
    const found=await d.query("SELECT id,content_sha256,effective_at,published_at FROM saas_legal_document_versions WHERE id=$1",[documentId]), doc=found.rows[0];
    if(!doc||!doc.published_at||new Date(String(doc.effective_at)).getTime()>Date.now()||String(doc.content_sha256)!==digest) throw new ApiError("validation","Document is not current/published or digest does not match");
    const id=randomUUID();
    const inserted=await d.query("INSERT INTO saas_tenant_legal_acceptances(id,tenant_id,document_version_id,accepted_by,accepted_sha256,accepted_at) VALUES($1,$2,$3,$4,$5,now()) ON CONFLICT(tenant_id,document_version_id) DO NOTHING RETURNING id,accepted_by,accepted_at,accepted_sha256",[id,c.tenantId,documentId,c.userId,digest]);
    if(inserted.rows[0]) {
      return Response.json({
        id:inserted.rows[0].id,
        accepted_at:inserted.rows[0].accepted_at,
        accepted_sha256:inserted.rows[0].accepted_sha256
      },{status:201});
    }
    const existing=await d.query("SELECT id,accepted_by,accepted_at,accepted_sha256 FROM saas_tenant_legal_acceptances WHERE tenant_id=$1 AND document_version_id=$2",[c.tenantId,documentId]);
    if(!existing.rows[0]) throw new ApiError("conflict","Legal acceptance could not be confirmed; retry the request");
    if(String(existing.rows[0].accepted_by)!==c.userId) throw new ApiError("conflict","This Tenant document has already been accepted by another administrator");
    return Response.json({
      id:existing.rows[0].id,
      accepted_at:existing.rows[0].accepted_at,
      accepted_sha256:existing.rows[0].accepted_sha256
    },{status:200});
  }
  throw new ApiError("not_found","Unknown product block action");
}

export async function GET(req: Request,{params}:{params:Promise<{block:string}>}) {
  const denied=await guardTenantApi(req); if(denied) return denied;
  try { return await getBlock((await params).block,new URL(req.url).searchParams); } catch(e) { return errorResponse(e); }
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
    if(block==="commercial") {
      const c=ctx(), d=db(), action=str(input.action,"action",40);
      if(c.tenantRole!=="tenant_admin") throw new ApiError("forbidden","Only Tenant administrators may manage commercial lifecycle state");
      if(action==="update_retry_state") {
        const subscriptionId=uuid(input.subscriptionId,"subscriptionId");
        const next=str(input.status,"status",32);
        if(!["pending","retry_scheduled","grace_period","restricted","paid","cancelled"].includes(next)) throw new ApiError("validation","Invalid payment lifecycle status");
        
        const nextRetryAt=input.nextRetryAt==null?null:new Date(str(input.nextRetryAt,"nextRetryAt",64));
        const graceEnds=input.gracePeriodEndsAt==null?null:new Date(str(input.gracePeriodEndsAt,"gracePeriodEndsAt",64));
        if(nextRetryAt&&!Number.isFinite(nextRetryAt.getTime())||graceEnds&&!Number.isFinite(graceEnds.getTime())) throw new ApiError("validation","Invalid retry/grace timestamp");
        const saved=await d.transaction(async tx=>{
          const subscription=await tx.query("SELECT id FROM saas_tenant_subscriptions WHERE tenant_id=$1 AND id=$2 FOR UPDATE",[c.tenantId,subscriptionId]);
          if(!subscription.rows[0]) throw new ApiError("not_found","Subscription not found");
          const current=await tx.query("SELECT status,retry_count FROM saas_payment_retry_state WHERE tenant_id=$1 AND subscription_id=$2 FOR UPDATE",[c.tenantId,subscriptionId]);
          const from=String(current.rows[0]?.status??"pending") as Parameters<typeof canTransitionPayment>[0];
          if(!canTransitionPayment(from,next as Parameters<typeof canTransitionPayment>[1])) throw new ApiError("conflict","Payment lifecycle transition is not allowed");
          if(next==="retry_scheduled"&&!nextRetryAt) throw new ApiError("validation","retry_scheduled requires an explicit nextRetryAt");
          if(next!=="retry_scheduled"&&nextRetryAt) throw new ApiError("validation","nextRetryAt is only valid for retry_scheduled");
          if(next==="grace_period"&&!graceEnds) throw new ApiError("validation","grace_period requires an explicit gracePeriodEndsAt");
          if(next!=="grace_period"&&graceEnds) throw new ApiError("validation","gracePeriodEndsAt is only valid for grace_period");
          const count=Number(current.rows[0]?.retry_count??0)+(next==="retry_scheduled"?1:0);
          const result=await tx.query("INSERT INTO saas_payment_retry_state(tenant_id,subscription_id,status,retry_count,next_retry_at,grace_period_ends_at,restricted_at,updated_at) VALUES($1,$2,$3,$4,$5,$6,CASE WHEN $3='restricted' THEN now() ELSE NULL END,now()) ON CONFLICT(tenant_id,subscription_id) DO UPDATE SET status=EXCLUDED.status,retry_count=EXCLUDED.retry_count,next_retry_at=EXCLUDED.next_retry_at,grace_period_ends_at=EXCLUDED.grace_period_ends_at,restricted_at=CASE WHEN EXCLUDED.status='restricted' THEN COALESCE(saas_payment_retry_state.restricted_at,now()) ELSE NULL END,updated_at=now() RETURNING subscription_id,status,retry_count,next_retry_at,grace_period_ends_at,restricted_at,updated_at",[c.tenantId,subscriptionId,next,count,nextRetryAt,graceEnds]);
          return result.rows[0];
        });
        return Response.json({...saved,automationEnabled:false});
      }
      if(action==="decide_refund") {
        const refundId=uuid(input.refundId,"refundId"), next=str(input.status,"status",20);
        if(next!=="approved"&&next!=="rejected") throw new ApiError("validation","Refund decision must be approved or rejected; provider execution is disabled");
        const saved=await d.transaction(async tx=>{
          const current=await tx.query("SELECT status FROM saas_refund_requests WHERE tenant_id=$1 AND id=$2 FOR UPDATE",[c.tenantId,refundId]);
          if(!current.rows[0]) throw new ApiError("not_found","Refund request not found");
          if(!canTransitionRefund(String(current.rows[0].status) as Parameters<typeof canTransitionRefund>[0],next as Parameters<typeof canTransitionRefund>[1])) throw new ApiError("conflict","Refund state transition is not allowed");
          const result=await tx.query("UPDATE saas_refund_requests SET status=$3,decided_by=$4,decided_at=now() WHERE tenant_id=$1 AND id=$2 RETURNING id,status,decided_by,decided_at",[c.tenantId,refundId,next,c.userId]);
          return result.rows[0];
        });
        return Response.json({...saved,executionEnabled:false});
      }
      if(action==="cancel_cancellation") {
        const cancellationId=uuid(input.cancellationId,"cancellationId");
        const saved=await d.query("UPDATE saas_subscription_cancellations SET status='cancelled' WHERE tenant_id=$1 AND id=$2 AND status='scheduled' RETURNING id,status",[c.tenantId,cancellationId]);
        if(!saved.rows[0]) throw new ApiError("conflict","Scheduled cancellation not found or no longer cancellable");
        return Response.json(saved.rows[0]);
      }
      throw new ApiError("validation","Unknown commercial action");
    }
    if(block==="onboarding") {
      const c=ctx(), d=db(), action=str(input.action,"action",40);
      if(action!=="transition_run") throw new ApiError("validation","Unknown onboarding action");
      if(c.tenantRole!=="tenant_admin") throw new ApiError("forbidden","Only Tenant administrators may change onboarding state");
      const runId=uuid(input.onboardingRunId,"onboardingRunId");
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
    const ticketId=uuid(input.ticketId,"ticketId");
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
    if(action==="toggle_notification_subscription") {
      const subscriptionId=uuid(input.subscriptionId,"subscriptionId");
      if(typeof input.enabled!=="boolean") throw new ApiError("validation","enabled must be boolean");
      const saved=await d.query("UPDATE saas_support_notification_subscriptions SET enabled=$4 WHERE tenant_id=$1 AND id=$2 AND ($3::boolean OR recipient_ref=$5) RETURNING id,channel,event_types,enabled,created_at",[c.tenantId,subscriptionId,c.tenantRole==="tenant_admin",input.enabled,c.userId]);
      if(!saved.rows[0]) throw new ApiError("not_found","Notification subscription not found");
      return Response.json({...saved.rows[0],dispatchEnabled:false});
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
