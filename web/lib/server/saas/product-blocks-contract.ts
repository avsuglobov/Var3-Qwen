/**
 * Contract-first backend foundation for approved product blocks 11–14.
 * This module is deliberately pure: it validates domain decisions without inventing
 * tariffs, model prices, SLA targets, legal wording, payment terms or conversion rates.
 */
export type AssistantModelMode = "auto" | "manual";
export type AssistantTask = "dialogue" | "writing" | "crm_analysis" | "document_processing" | "crm_enrichment" | "company_analytics" | "workflow_automation";
export type KnowledgeSourceKind = "file" | "document" | "url" | "sync";
export type TicketStatus = "open" | "in_progress" | "waiting_customer" | "waiting_internal" | "resolved" | "closed";
export type TicketPriority = "low" | "normal" | "high" | "critical";
export type OnboardingStatus = "draft" | "provisioning" | "active" | "failed" | "cancelled";
export type ImportStatus = "pending" | "validating" | "ready" | "running" | "completed" | "failed" | "cancelled";
export type CommercialDocumentKind = "offer" | "contract" | "data_processing" | "enterprise_addendum" | "commercial_terms";
export type PaymentLifecycleStatus = "pending" | "retry_scheduled" | "grace_period" | "restricted" | "paid" | "cancelled";
export type RefundStatus = "requested" | "approved" | "rejected" | "processing" | "completed" | "failed";

export interface CommercialReadProjection {
  includeFinancialRecords: boolean;
  acceptanceActorOnly: boolean;
}

/** Financial lifecycle records are Tenant Admin-only; members see only their own legal acceptance. */
export function commercialReadProjection(role: "tenant_admin" | "member"): CommercialReadProjection {
  return role === "tenant_admin"
    ? { includeFinancialRecords: true, acceptanceActorOnly: false }
    : { includeFinancialRecords: false, acceptanceActorOnly: true };
}

export interface AssistantVersionReadProjection {
  ownerOnly: boolean;
}

/** Internal assistant configuration is Tenant Admin-wide, but member-readable only for owned assistants. */
export function assistantVersionReadProjection(role: "tenant_admin" | "member"): AssistantVersionReadProjection {
  return { ownerOnly: role !== "tenant_admin" };
}

const ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/;
const CODE = /^[a-z][a-z0-9_.-]{1,119}$/;
const IMPORT_TARGET = /^[a-z][A-Za-z0-9_.-]{1,119}$/;
const TASKS: readonly AssistantTask[] = ["dialogue", "writing", "crm_analysis", "document_processing", "crm_enrichment", "company_analytics", "workflow_automation"];

export interface AssistantTaskRule {
  task: AssistantTask;
  provider?: string;
  model?: string;
  maxCostMinor?: number;
  quality?: "economy" | "balanced" | "quality";
}
export interface AssistantDefinition {
  id: string;
  name: string;
  instruction?: string;
  modelMode: AssistantModelMode;
  manualModel?: { provider: string; model: string } | null;
  taskRules: readonly AssistantTaskRule[];
  knowledgeSourceIds: readonly string[];
  crmPermissions: readonly string[];
  assistantLimits: Readonly<Record<string, number>>;
  version: number;
}
export function validateAssistantDefinition(value: unknown): string[] {
  const errors: string[] = [];
  if (!value || typeof value !== "object" || Array.isArray(value)) return ["assistant_definition_invalid"];
  const definition = value as AssistantDefinition;
  if (typeof definition.id !== "string" || !ID.test(definition.id) || typeof definition.name !== "string" || !definition.name.trim() || definition.name.length > 120) errors.push("assistant_identity_invalid");
  if (definition.instruction !== undefined && (typeof definition.instruction !== "string" || definition.instruction.length > 12000)) errors.push("assistant_instruction_invalid");
  if (definition.modelMode !== "auto" && definition.modelMode !== "manual") errors.push("assistant_model_mode_invalid");
  if (definition.modelMode === "manual" && (!definition.manualModel || typeof definition.manualModel.provider !== "string" || !definition.manualModel.provider.trim() || typeof definition.manualModel.model !== "string" || !definition.manualModel.model.trim())) errors.push("manual_model_required");
  if (definition.modelMode === "auto" && definition.manualModel != null) errors.push("manual_model_not_allowed_in_auto_mode");
  if (!Number.isSafeInteger(definition.version) || definition.version < 1) errors.push("assistant_version_invalid");
  if (!Array.isArray(definition.taskRules)) {
    errors.push("assistant_task_rules_invalid");
  } else {
    const seen = new Set<AssistantTask>();
    for (const rawRule of definition.taskRules as readonly unknown[]) {
      if (!rawRule || typeof rawRule !== "object" || Array.isArray(rawRule)) {
        errors.push("assistant_task_rule_invalid_or_duplicate");
        continue;
      }
      const rule = rawRule as Partial<AssistantTaskRule>;
      if (typeof rule.task !== "string" || !TASKS.includes(rule.task as AssistantTask) || seen.has(rule.task as AssistantTask)) {
        errors.push("assistant_task_rule_invalid_or_duplicate");
      } else {
        seen.add(rule.task as AssistantTask);
      }
      if (rule.provider !== undefined && (typeof rule.provider !== "string" || !rule.provider.trim() || rule.provider.length > 80)) errors.push("assistant_task_provider_invalid");
      if (rule.model !== undefined && (typeof rule.model !== "string" || !rule.model.trim() || rule.model.length > 160)) errors.push("assistant_task_model_invalid");
      if (rule.quality !== undefined && !["economy", "balanced", "quality"].includes(String(rule.quality))) errors.push("assistant_task_quality_invalid");
      if (rule.maxCostMinor !== undefined && (!Number.isSafeInteger(rule.maxCostMinor) || Number(rule.maxCostMinor) < 0)) errors.push("assistant_cost_limit_invalid");
    }
  }
  if (!Array.isArray(definition.knowledgeSourceIds) || new Set(definition.knowledgeSourceIds).size !== definition.knowledgeSourceIds.length || definition.knowledgeSourceIds.some((id) => typeof id !== "string" || !ID.test(id))) errors.push("knowledge_source_reference_invalid");
  if (!Array.isArray(definition.crmPermissions) || definition.crmPermissions.some((permission) => typeof permission !== "string" || !CODE.test(permission))) errors.push("assistant_crm_permission_invalid");
  if (!definition.assistantLimits || typeof definition.assistantLimits !== "object" || Array.isArray(definition.assistantLimits)) {
    errors.push("assistant_limit_invalid");
  } else {
    for (const [key, limit] of Object.entries(definition.assistantLimits)) {
      if (!CODE.test(key) || !Number.isSafeInteger(limit) || limit < 0) errors.push("assistant_limit_invalid");
    }
  }
  return errors;
}

export interface KnowledgeSourceAccess {
  tenantId: string;
  sourceTenantId: string;
  status: "active" | "disabled" | "pending";
  allowedUserIds: readonly string[] | null;
  allowedAssistantIds: readonly string[] | null;
}
export function canReadKnowledgeSource(input: {
  tenantId: string; userId: string; assistantId: string; source: KnowledgeSourceAccess;
}): boolean {
  const source = input.source;
  return input.tenantId === source.tenantId && input.tenantId === source.sourceTenantId &&
    source.status === "active" &&
    (source.allowedUserIds === null || source.allowedUserIds.includes(input.userId)) &&
    (source.allowedAssistantIds === null || source.allowedAssistantIds.includes(input.assistantId));
}

export interface SlaPolicy {
  planCode: string;
  firstResponseMinutes: number | null;
  resolutionMinutes: number | null;
  businessCalendarId: string | null;
  escalationRules: readonly { afterMinutes: number; priorityAtLeast: TicketPriority; notifyRole: string }[];
}
export function validateSlaPolicy(policy: SlaPolicy): string[] {
  const errors: string[] = [];
  if (!/^[a-z][a-z0-9_-]{1,63}$/.test(policy.planCode)) errors.push("sla_plan_code_invalid");
  for (const value of [policy.firstResponseMinutes, policy.resolutionMinutes]) {
    if (value !== null && (!Number.isSafeInteger(value) || value <= 0)) errors.push("sla_target_invalid");
  }
  for (const rule of policy.escalationRules) {
    if (!Number.isSafeInteger(rule.afterMinutes) || rule.afterMinutes <= 0 || !CODE.test(rule.notifyRole)) errors.push("sla_escalation_invalid");
  }
  return errors;
}
const TICKET_TRANSITIONS: Readonly<Record<TicketStatus, readonly TicketStatus[]>> = {
  open: ["in_progress", "waiting_customer", "waiting_internal", "resolved", "closed"],
  in_progress: ["waiting_customer", "waiting_internal", "resolved", "closed"],
  waiting_customer: ["in_progress", "resolved", "closed"],
  waiting_internal: ["in_progress", "waiting_customer", "resolved", "closed"],
  resolved: ["open", "closed"],
  closed: []
};
export function canTransitionTicket(from: TicketStatus, to: TicketStatus): boolean {
  return TICKET_TRANSITIONS[from]?.includes(to) ?? false;
}
export function escalationRecipients(input: {
  priority: TicketPriority; elapsedMinutes: number; rules: SlaPolicy["escalationRules"];
}): string[] {
  if (!Number.isSafeInteger(input.elapsedMinutes) || input.elapsedMinutes < 0) return [];
  const rank: Record<TicketPriority, number> = { low: 0, normal: 1, high: 2, critical: 3 };
  return [...new Set(input.rules.filter((rule) => input.elapsedMinutes >= rule.afterMinutes &&
    rank[input.priority] >= rank[rule.priorityAtLeast]).map((rule) => rule.notifyRole))];
}

export interface ImportFieldMapping { sourceField: string; targetField: string; required: boolean }
export interface ImportPlan {
  tenantId: string;
  sourceFormat: "csv" | "json" | "xlsx" | "crm_export";
  mappings: readonly ImportFieldMapping[];
  rows: number;
  targetWorkspaceId: string;
  validationErrors: readonly string[];
}
export function validateImportPlan(plan: ImportPlan): string[] {
  const errors = [...plan.validationErrors];
  if (!ID.test(plan.tenantId) || !ID.test(plan.targetWorkspaceId)) errors.push("import_scope_invalid");
  if (!Number.isSafeInteger(plan.rows) || plan.rows < 0) errors.push("import_row_count_invalid");
  const source = new Set<string>();
  const targets = new Set<string>();
  for (const mapping of plan.mappings) {
    if (!mapping.sourceField.trim() || !IMPORT_TARGET.test(mapping.targetField)) errors.push("import_mapping_invalid");
    if (source.has(mapping.sourceField) || targets.has(mapping.targetField)) errors.push("import_mapping_duplicate");
    source.add(mapping.sourceField);
    targets.add(mapping.targetField);
  }
  if (!plan.mappings.some((mapping) => mapping.required)) errors.push("import_required_mapping_missing");
  return errors;
}
export function canActivateDemoTenant(input: {
  tenantId: string; productionTenantId: string; dataNamespace: string; productionNamespace: string;
}): boolean {
  return ID.test(input.tenantId) && input.tenantId !== input.productionTenantId &&
    Boolean(input.dataNamespace.trim()) && input.dataNamespace !== input.productionNamespace;
}
export function canTransitionOnboarding(from: OnboardingStatus, to: OnboardingStatus): boolean {
  const transitions: Record<OnboardingStatus, readonly OnboardingStatus[]> = {
    draft: ["provisioning", "cancelled"], provisioning: ["active", "failed", "cancelled"],
    active: [], failed: ["provisioning", "cancelled"], cancelled: []
  };
  return transitions[from].includes(to);
}
export function canTransitionImport(from: ImportStatus, to: ImportStatus): boolean {
  const transitions: Record<ImportStatus, readonly ImportStatus[]> = {
    pending: ["validating", "cancelled"], validating: ["ready", "failed", "cancelled"],
    ready: ["running", "cancelled"], running: ["completed", "failed"], completed: [],
    failed: ["validating", "cancelled"], cancelled: []
  };
  return transitions[from].includes(to);
}

export type ImportRowOutcomeStatus = "processing" | "created" | "replayed" | "rejected" | "failed";
export type ImportRowRecoveryAction =
  | "retry"
  | "already_created"
  | "already_replayed"
  | "already_rejected"
  | "reconcile_created"
  | "conflict";

/** Decide recovery from durable row provenance; a matching lead ID alone is never ownership proof. */
export function resolveImportRowRecovery(input: {
  storedStatus: ImportRowOutcomeStatus;
  storedSourceRowDigest: string;
  incomingSourceRowDigest: string;
  leadExists: boolean;
  reservedLeadIdMatches: boolean;
}): ImportRowRecoveryAction {
  if (!/^[a-f0-9]{64}$/.test(input.incomingSourceRowDigest) ||
      input.storedSourceRowDigest !== input.incomingSourceRowDigest) return "conflict";
  if (input.storedStatus === "created") return input.leadExists && input.reservedLeadIdMatches ? "already_created" : "conflict";
  if (input.storedStatus === "replayed") return input.leadExists && input.reservedLeadIdMatches ? "already_replayed" : "conflict";
  if (input.storedStatus === "rejected") return input.leadExists ? "conflict" : "already_rejected";
  if (input.leadExists) return input.reservedLeadIdMatches ? "reconcile_created" : "conflict";
  return "retry";
}

export interface ImportSnapshotRow {
  rowNumber: number;
  status: ImportRowOutcomeStatus;
  leadId: string | null;
  /** Deterministic import Lead ID, available even when a rejected row has no reservation. */
  expectedLeadId?: string;
}
export interface ImportSnapshotMismatch {
  rowNumber: number;
  status: ImportRowOutcomeStatus;
  leadId: string | null;
  reason: "terminal_lead_missing" | "rejected_lead_present" | "reserved_lead_unexpectedly_present";
}
export interface ImportSnapshotReconciliation {
  checkedRows: number;
  consistentRows: number;
  recoverableRows: number;
  mismatchCount: number;
  mismatches: ImportSnapshotMismatch[];
}
/** Read-only comparison of durable row outcomes against the CRM snapshot for the job Workspace. */
export function reconcileImportSnapshot(input: {
  rows: readonly ImportSnapshotRow[];
  snapshotLeadIds: ReadonlySet<string>;
}): ImportSnapshotReconciliation {
  let consistentRows = 0;
  let recoverableRows = 0;
  const mismatches: ImportSnapshotMismatch[] = [];
  for (const row of input.rows) {
    const reservedLeadExists = row.leadId !== null && input.snapshotLeadIds.has(row.leadId);
    const expectedLeadId = row.leadId ?? row.expectedLeadId ?? null;
    const expectedLeadExists = expectedLeadId !== null && input.snapshotLeadIds.has(expectedLeadId);
    let reason: ImportSnapshotMismatch["reason"] | null = null;
    if (row.status === "created" || row.status === "replayed") {
      if (!row.leadId || !reservedLeadExists) reason = "terminal_lead_missing";
    } else if (row.status === "rejected") {
      if (expectedLeadExists) reason = "rejected_lead_present";
    } else if (row.status === "processing" || row.status === "failed") {
      if (reservedLeadExists && row.leadId) {
        recoverableRows++;
        continue;
      }
      if (expectedLeadExists) reason = "reserved_lead_unexpectedly_present";
    }
    if (reason) {
      if (mismatches.length < 200) mismatches.push({ ...row, leadId: row.leadId ?? row.expectedLeadId ?? null, reason });
    } else {
      consistentRows++;
    }
  }
  return {
    checkedRows: input.rows.length,
    consistentRows,
    recoverableRows,
    mismatchCount: input.rows.filter(row => {
      const exists = row.leadId !== null && input.snapshotLeadIds.has(row.leadId);
      const expectedId = row.leadId ?? row.expectedLeadId ?? null;
      const expectedExists = expectedId !== null && input.snapshotLeadIds.has(expectedId);
      return ((row.status === "created" || row.status === "replayed") && (!row.leadId || !exists)) ||
        (row.status === "rejected" && expectedExists) ||
        ((row.status === "processing" || row.status === "failed") && !exists && expectedExists);
    }).length,
    mismatches
  };
}

export interface ImportRowOutcomeCounts {
  expectedRows: number;
  processing: number;
  created: number;
  replayed: number;
  rejected: number;
  failed: number;
}
export interface ImportRowOutcomeSummary extends ImportRowOutcomeCounts {
  persistedRows: number;
  accepted: number;
  terminal: boolean;
  consistent: boolean;
}
/** A job is complete only when every expected row has exactly one terminal persisted outcome. */
export function summarizeImportRowOutcomes(counts: ImportRowOutcomeCounts): ImportRowOutcomeSummary {
  const values = [counts.expectedRows, counts.processing, counts.created, counts.replayed, counts.rejected, counts.failed];
  if (values.some(value => !Number.isSafeInteger(value) || value < 0)) {
    return { ...counts, persistedRows: 0, accepted: 0, terminal: false, consistent: false };
  }
  const persistedRows = counts.processing + counts.created + counts.replayed + counts.rejected + counts.failed;
  const terminal = counts.processing === 0 && counts.failed === 0;
  const consistent = persistedRows === counts.expectedRows;
  return { ...counts, persistedRows, accepted: counts.created + counts.replayed, terminal, consistent };
}

/** Terminal row outcomes are immutable; only failed/processing rows can resume processing. */
export function canTransitionImportRow(from: ImportRowOutcomeStatus, to: ImportRowOutcomeStatus): boolean {
  const transitions: Record<ImportRowOutcomeStatus, readonly ImportRowOutcomeStatus[]> = {
    processing: ["created", "replayed", "rejected", "failed"],
    created: [], replayed: [], rejected: [],
    failed: ["processing"]
  };
  return transitions[from].includes(to);
}

export interface LegalDocumentVersion {
  id: string; kind: CommercialDocumentKind; version: number; contentSha256: string;
  effectiveAt: string; published: boolean;
}
export function validateLegalDocument(document: LegalDocumentVersion): string[] {
  const errors: string[] = [];
  if (!ID.test(document.id) || !Number.isSafeInteger(document.version) || document.version < 1) errors.push("legal_document_identity_invalid");
  if (!/^[a-f0-9]{64}$/i.test(document.contentSha256)) errors.push("legal_document_digest_invalid");
  if (!Number.isFinite(Date.parse(document.effectiveAt))) errors.push("legal_document_effective_date_invalid");
  return errors;
}
export function canAcceptCommercialDocument(input: {
  document: LegalDocumentVersion; acceptedSha256: string; acceptedAt: string;
}): boolean {
  return input.document.published && input.acceptedSha256 === input.document.contentSha256 &&
    Number.isFinite(Date.parse(input.acceptedAt)) && Date.parse(input.acceptedAt) >= Date.parse(input.document.effectiveAt);
}
const PAYMENT_TRANSITIONS: Readonly<Record<PaymentLifecycleStatus, readonly PaymentLifecycleStatus[]>> = {
  pending: ["retry_scheduled", "grace_period", "paid", "cancelled"],
  retry_scheduled: ["retry_scheduled", "grace_period", "paid", "restricted", "cancelled"],
  grace_period: ["retry_scheduled", "paid", "restricted", "cancelled"],
  restricted: ["paid", "cancelled"],
  paid: ["cancelled"],
  cancelled: []
};
export function canTransitionPayment(from: PaymentLifecycleStatus, to: PaymentLifecycleStatus): boolean {
  return PAYMENT_TRANSITIONS[from]?.includes(to) ?? false;
}
const REFUND_TRANSITIONS: Readonly<Record<RefundStatus, readonly RefundStatus[]>> = {
  requested: ["approved", "rejected"], approved: ["processing", "rejected"],
  rejected: [], processing: ["completed", "failed"], completed: [], failed: ["processing"]
};
export function canTransitionRefund(from: RefundStatus, to: RefundStatus): boolean {
  return REFUND_TRANSITIONS[from]?.includes(to) ?? false;
}
export function accessUntilPeriodEnd(input: { cancelledAt: string; periodEnd: string }): boolean {
  const cancelled = Date.parse(input.cancelledAt);
  const end = Date.parse(input.periodEnd);
  return Number.isFinite(cancelled) && Number.isFinite(end) && cancelled < end;
}
export function validateRefundRequest(input: {
  amountMinor: number; paidAmountMinor: number; customerType: "individual" | "sole_proprietor" | "company";
  contractRef: string | null; reason: string;
}): string[] {
  const errors: string[] = [];
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0 ||
      !Number.isSafeInteger(input.paidAmountMinor) || input.paidAmountMinor < input.amountMinor) errors.push("refund_amount_invalid");
  if (!input.reason.trim() || input.reason.length > 1000) errors.push("refund_reason_invalid");
  if (input.customerType !== "individual" && !input.contractRef?.trim()) errors.push("refund_contract_reference_required");
  return errors;
}
