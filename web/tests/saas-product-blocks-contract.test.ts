import { describe, expect, it } from "vitest";
import {
  accessUntilPeriodEnd, assistantVersionReadProjection, canAcceptCommercialDocument, canReadKnowledgeSource, commercialReadProjection,
  canTransitionImport, canTransitionOnboarding, canTransitionPayment, canTransitionRefund,
  canTransitionTicket, canActivateDemoTenant, escalationRecipients, validateAssistantDefinition,
  validateImportPlan, validateLegalDocument, validateRefundRequest, validateSlaPolicy,
  canTransitionImportRow, resolveImportRowRecovery, summarizeImportRowOutcomes, reconcileImportSnapshot
} from "@/lib/server/saas/product-blocks-contract";

describe("product blocks 11–14 contracts", () => {
  it("limits commercial financial records to Tenant Admin and scopes member acceptances to the actor", () => {
    expect(commercialReadProjection("tenant_admin")).toEqual({includeFinancialRecords:true,acceptanceActorOnly:false});
    expect(commercialReadProjection("member")).toEqual({includeFinancialRecords:false,acceptanceActorOnly:true});
  });

  it("limits internal assistant-version configuration to the owner for Tenant members", () => {
    expect(assistantVersionReadProjection("tenant_admin")).toEqual({ownerOnly:false});
    expect(assistantVersionReadProjection("member")).toEqual({ownerOnly:true});
  });

  it("validates assistant model mode, task routing, limits and references", () => {
    const base = { id:"a1", name:"Sales", instruction:"Помогай команде продаж.", modelMode:"manual" as const, manualModel:{provider:"p",model:"m"},
      taskRules:[{task:"writing" as const, provider:"provider-a", model:"model-a"}],
      knowledgeSourceIds:["k1"], crmPermissions:["leads.view"], assistantLimits:{maxInputChars:1000,maxImages:2,maxAttachments:3}, version:1 };
    expect(validateAssistantDefinition(base)).toEqual([]);
    expect(validateAssistantDefinition({...base, assistantLimits:{runs:0}})).toContain("assistant_limit_invalid");
    expect(validateAssistantDefinition({...base, taskRules:[{task:"writing",quality:"balanced"}] as never})).toContain("assistant_task_rule_field_not_enforced");
    expect(validateAssistantDefinition({...base, taskRules:[{task:"writing",maxCostMinor:100}] as never})).toContain("assistant_task_rule_field_not_enforced");
    expect(validateAssistantDefinition({...base, modelMode:"auto", manualModel:{provider:"p",model:"m"}})).toContain("manual_model_not_allowed_in_auto_mode");
    expect(validateAssistantDefinition({...base, assistantLimits:{runs:-1}})).toContain("assistant_limit_invalid");
    expect(validateAssistantDefinition({...base, instruction:"x".repeat(12001)})).toContain("assistant_instruction_invalid");
    expect(validateAssistantDefinition({...base, taskRules:[null] as never})).toContain("assistant_task_rule_invalid_or_duplicate");
    
    expect(validateAssistantDefinition({...base, taskRules:"not-an-array" as never})).toContain("assistant_task_rules_invalid");
  });

  it("enforces tenant, user, assistant and source-state knowledge boundaries", () => {
    const source = {tenantId:"t1",sourceTenantId:"t1",status:"active" as const,allowedUserIds:["u1"],allowedAssistantIds:["a1"]};
    expect(canReadKnowledgeSource({tenantId:"t1",userId:"u1",assistantId:"a1",source})).toBe(true);
    expect(canReadKnowledgeSource({tenantId:"t2",userId:"u1",assistantId:"a1",source})).toBe(false);
    expect(canReadKnowledgeSource({tenantId:"t1",userId:"u2",assistantId:"a1",source})).toBe(false);
  });

  it("keeps SLA values explicit and resolves escalation roles by priority and elapsed time", () => {
    const policy = {planCode:"starter",firstResponseMinutes:null,resolutionMinutes:null,businessCalendarId:null,
      escalationRules:[{afterMinutes:30,priorityAtLeast:"high" as const,notifyRole:"support_admin"}]};
    expect(validateSlaPolicy(policy)).toEqual([]);
    expect(escalationRecipients({priority:"normal",elapsedMinutes:60,rules:policy.escalationRules})).toEqual([]);
    expect(escalationRecipients({priority:"critical",elapsedMinutes:60,rules:policy.escalationRules})).toEqual(["support_admin"]);
    expect(validateSlaPolicy({...policy,firstResponseMinutes:0})).toContain("sla_target_invalid");
  });

  it("guards ticket lifecycle transitions", () => {
    expect(canTransitionTicket("open","in_progress")).toBe(true);
    expect(canTransitionTicket("closed","open")).toBe(false);
  });

  it("validates mapped imports and rejects duplicate source or target mappings", () => {
    const plan = {tenantId:"t1",sourceFormat:"csv" as const,rows:12,targetWorkspaceId:"w1",validationErrors:[],
      mappings:[{sourceField:"Name",targetField:"leads.name",required:true}]};
    expect(validateImportPlan(plan)).toEqual([]);
    expect(validateImportPlan({...plan,sourceFormat:"json",mappings:[
      {sourceField:"name",targetField:"name",required:true},
      {sourceField:"stageId",targetField:"stageId",required:true},
      {sourceField:"funnelId",targetField:"funnelId",required:true},
      {sourceField:"agentId",targetField:"agentId",required:true}
    ]})).toEqual([]);
    expect(validateImportPlan({...plan,mappings:[...plan.mappings,{sourceField:"Name2",targetField:"leads.name",required:false}]})).toContain("import_mapping_duplicate");
  });

  it("recovers partial import rows only when the reserved provenance and source digest match", () => {
    const digest = "a".repeat(64);
    const base = {
      storedSourceRowDigest: digest,
      incomingSourceRowDigest: digest,
      leadExists: false,
      reservedLeadIdMatches: true
    };
    expect(resolveImportRowRecovery({...base, storedStatus:"processing"})).toBe("retry");
    expect(resolveImportRowRecovery({...base, storedStatus:"failed", leadExists:true})).toBe("reconcile_created");
    expect(resolveImportRowRecovery({...base, storedStatus:"processing", leadExists:true, reservedLeadIdMatches:true})).toBe("reconcile_created");
    expect(resolveImportRowRecovery({...base, storedStatus:"processing", leadExists:true, reservedLeadIdMatches:false})).toBe("conflict");
    expect(resolveImportRowRecovery({...base, storedStatus:"created", leadExists:true})).toBe("already_created");
    expect(resolveImportRowRecovery({...base, storedStatus:"created", leadExists:false})).toBe("conflict");
    expect(resolveImportRowRecovery({...base, storedStatus:"created", leadExists:true, reservedLeadIdMatches:false})).toBe("conflict");
    expect(resolveImportRowRecovery({...base, storedStatus:"replayed", leadExists:true})).toBe("already_replayed");
    expect(resolveImportRowRecovery({...base, storedStatus:"replayed", leadExists:false})).toBe("conflict");
    expect(resolveImportRowRecovery({...base, storedStatus:"rejected"})).toBe("already_rejected");
    expect(resolveImportRowRecovery({...base, storedStatus:"rejected", leadExists:true})).toBe("conflict");
    expect(resolveImportRowRecovery({...base, storedStatus:"failed", incomingSourceRowDigest:"b".repeat(64)})).toBe("conflict");
    expect(resolveImportRowRecovery({...base, storedStatus:"processing", leadExists:true, reservedLeadIdMatches:false})).toBe("conflict");
    expect(canTransitionImportRow("failed","processing")).toBe(true);
    expect(canTransitionImportRow("processing","created")).toBe(true);
    expect(canTransitionImportRow("created","failed")).toBe(false);
    expect(canTransitionImportRow("rejected","processing")).toBe(false);
  });

  it("reconciles durable import row outcomes against the CRM snapshot without mutating either store", () => {
    const result = reconcileImportSnapshot({
      rows: [
        {rowNumber:1,status:"created",leadId:"lead-1"},
        {rowNumber:2,status:"replayed",leadId:"lead-2"},
        {rowNumber:3,status:"rejected",leadId:null},
        {rowNumber:4,status:"created",leadId:"lead-missing"},
        {rowNumber:5,status:"rejected",leadId:null,expectedLeadId:"lead-5"},
        {rowNumber:6,status:"processing",leadId:"lead-6"},
        {rowNumber:7,status:"failed",leadId:"lead-7"},
        {rowNumber:8,status:"failed",leadId:null},
        {rowNumber:9,status:"processing",leadId:null,expectedLeadId:"lead-9"}
      ],
      snapshotLeadIds:new Set(["lead-1","lead-2","lead-5","lead-6","lead-9"])
    });
    expect(result).toMatchObject({
      checkedRows:9,
      consistentRows:5,
      recoverableRows:1,
      mismatchCount:3,
      mismatches:[
        {rowNumber:4,reason:"terminal_lead_missing"},
        {rowNumber:5,reason:"rejected_lead_present"},
        {rowNumber:9,reason:"reserved_lead_unexpectedly_present"}
      ]
    });
  });

  it("requires every expected import row to have one terminal persisted outcome before job completion", () => {
    const complete = summarizeImportRowOutcomes({expectedRows:4,processing:0,created:2,replayed:1,rejected:1,failed:0});
    expect(complete).toMatchObject({persistedRows:4,accepted:3,terminal:true,consistent:true});
    expect(summarizeImportRowOutcomes({expectedRows:4,processing:1,created:2,replayed:0,rejected:1,failed:0})).toMatchObject({terminal:false,consistent:true});
    expect(summarizeImportRowOutcomes({expectedRows:4,processing:0,created:2,replayed:0,rejected:1,failed:0})).toMatchObject({terminal:true,consistent:false});
    expect(summarizeImportRowOutcomes({expectedRows:4,processing:0,created:-1,replayed:0,rejected:5,failed:0})).toMatchObject({terminal:false,consistent:false});
  });

  it("requires demo data namespace isolation and explicit onboarding transitions", () => {
    expect(canActivateDemoTenant({tenantId:"demo",productionTenantId:"prod",dataNamespace:"demo_ns",productionNamespace:"prod_ns"})).toBe(true);
    expect(canActivateDemoTenant({tenantId:"prod",productionTenantId:"prod",dataNamespace:"demo_ns",productionNamespace:"prod_ns"})).toBe(false);
    expect(canTransitionOnboarding("draft","provisioning")).toBe(true);
    expect(canTransitionOnboarding("active","failed")).toBe(false);
    expect(canTransitionImport("ready","running")).toBe(true);
  });

  it("binds legal acceptance to published immutable document digest and effective date", () => {
    const doc = {id:"offer-v1",kind:"offer" as const,version:1,contentSha256:"a".repeat(64),effectiveAt:"2026-01-01T00:00:00Z",published:true};
    expect(validateLegalDocument(doc)).toEqual([]);
    expect(canAcceptCommercialDocument({document:doc,acceptedSha256:doc.contentSha256,acceptedAt:"2026-01-02T00:00:00Z"})).toBe(true);
    expect(canAcceptCommercialDocument({document:{...doc,published:false},acceptedSha256:doc.contentSha256,acceptedAt:"2026-01-02T00:00:00Z"})).toBe(false);
  });

  it("models payment retry, grace, restricted mode and cancellation as explicit transitions", () => {
    expect(canTransitionPayment("pending","retry_scheduled")).toBe(true);
    expect(canTransitionPayment("restricted","paid")).toBe(true);
    expect(canTransitionPayment("cancelled","paid")).toBe(false);
    expect(accessUntilPeriodEnd({cancelledAt:"2026-01-01T00:00:00Z",periodEnd:"2026-02-01T00:00:00Z"})).toBe(true);
  });

  it("requires customer-aware refund evidence without inventing legal policy", () => {
    const valid = {amountMinor:100,paidAmountMinor:500,customerType:"company" as const,contractRef:"contract-1",reason:"Duplicate payment"};
    expect(validateRefundRequest(valid)).toEqual([]);
    expect(validateRefundRequest({...valid,contractRef:null})).toContain("refund_contract_reference_required");
    expect(canTransitionRefund("requested","approved")).toBe(true);
    expect(canTransitionRefund("completed","processing")).toBe(false);
  });
});
