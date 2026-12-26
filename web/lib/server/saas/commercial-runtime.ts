import { createHash, randomUUID } from "node:crypto";
import { getServerStore } from "@/lib/server/store";
import {
  evaluateNumericEntitlement,
  type EntitlementDecision,
  type NumericEntitlementKey,
  type PlanVersionSnapshot,
  type SubscriptionSnapshot
} from "./entitlements";
import { validateBillingIdempotencyKey } from "./subscription-contract";

interface QueryResult {
  rows: Record<string, unknown>[];
  rowCount?: number | null;
}
interface Queryable {
  query(sql: string, values?: unknown[]): Promise<QueryResult>;
}
interface TransactionalStore extends Queryable {
  transaction<T>(work: (client: Queryable) => Promise<T>): Promise<T>;
}
function commercialStore(): TransactionalStore {
  const driver = getServerStore().driver;
  if (driver.name !== "postgres") throw new Error("SaaS commercial runtime requires PostgreSQL");
  const candidate = driver as typeof driver & Partial<TransactionalStore>;
  if (typeof candidate.transaction !== "function" || typeof candidate.query !== "function") {
    throw new Error("SaaS commercial transaction capability is unavailable");
  }
  return candidate as TransactionalStore;
}
async function readyCommercialStore(): Promise<TransactionalStore> {
  const store = commercialStore();
  const readiness = getServerStore().driver as unknown as { whenReady?: () => Promise<void> };
  if (typeof readiness.whenReady === "function") await readiness.whenReady();
  return store;
}
function requiredText(value: string, field: string, max = 200): string {
  const normalized = value.trim();
  if (!normalized || normalized.length > max) throw new Error(`Invalid ${field}`);
  return normalized;
}
async function requirePlatformOperator(client: Queryable, actorUserId: string): Promise<void> {
  const grant = await client.query(
    "SELECT user_id FROM saas_platform_operator_grants WHERE user_id = $1 AND status = 'active' FOR SHARE",
    [actorUserId]
  );
  if (!grant.rows.length) throw new Error("Active platform operator grant required");
}
async function audit(
  client: Queryable,
  actorUserId: string,
  tenantId: string | null,
  action: string,
  targetType: string,
  targetId: string,
  metadata: Record<string, unknown>
): Promise<void> {
  await client.query(
    `INSERT INTO saas_control_plane_audit
       (id, actor_user_id, tenant_id, workspace_id, action, target_type, target_id, outcome, metadata)
     VALUES ($1, $2, $3, NULL, $4, $5, $6, 'success', $7::jsonb)`,
    [randomUUID(), actorUserId, tenantId, action, targetType, targetId, JSON.stringify(metadata)]
  );
}

export interface PublishedPlanVersion {
  planId: string;
  planCode: string;
  planName: string;
  planVersionId: string;
  version: number;
  currency: string;
  amountMinor: number;
  billingInterval: "month" | "year";
  entitlements: Readonly<Record<string, unknown>>;
  publishedAt: string;
}

/** Public-facing catalog read model intentionally excludes drafts and retired versions. */
export async function listPublishedPlanVersions(): Promise<PublishedPlanVersion[]> {
  const store = await readyCommercialStore();
  const result = await store.query(
    `SELECT c.id AS plan_id, c.code AS plan_code, c.name AS plan_name,
            p.id AS plan_version_id, p.version, p.currency, p.amount_minor,
            p.billing_interval, p.entitlements, p.published_at
       FROM saas_plan_catalog c
       JOIN saas_plan_versions p ON p.plan_id = c.id
       JOIN saas_commercial_owner_approvals pa
         ON pa.id = p.owner_approval_evidence_id AND pa.action_type = 'plan.publish'
        AND pa.target_id = p.id::text AND pa.status = 'consumed'
        AND pa.consumed_by = p.published_by AND pa.approved_by = p.owner_approved_by
        AND pa.approval_ref = p.owner_approval_ref AND pa.approved_at = p.owner_approved_at
        AND pa.terms_snapshot = jsonb_build_object(
          'planId', p.plan_id::text, 'version', p.version, 'currency', btrim(p.currency),
          'amountMinor', p.amount_minor, 'billingInterval', p.billing_interval, 'entitlements', p.entitlements
        )
      WHERE p.status = 'published'
      ORDER BY c.code, p.version DESC`
  );
  return result.rows.map((row) => {
    const amountMinor = Number(row.amount_minor);
    if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) {
      throw new Error("Published plan amount is outside the supported safe integer range");
    }
    return {
      planId: String(row.plan_id),
      planCode: String(row.plan_code),
      planName: String(row.plan_name),
      planVersionId: String(row.plan_version_id),
      version: Number(row.version),
      currency: String(row.currency).trim(),
      amountMinor,
      billingInterval: row.billing_interval as "month" | "year",
      entitlements: parseEntitlements(row.entitlements),
      publishedAt: row.published_at instanceof Date ? row.published_at.toISOString() : new Date(String(row.published_at)).toISOString()
    };
  });
}

export interface PlanDraftInput {
  actorUserId: string;
  code: string;
  name: string;
  currency?: string | null;
  amountMinor?: number | null;
  billingInterval?: "month" | "year" | null;
  entitlements?: Readonly<Record<string, unknown>>;
}
export interface OwnerApproval {
  evidenceId: string;
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(",")}}`;
}
function termsDigest(actionType: string, targetId: string, terms: Record<string, unknown>): string {
  return createHash("sha256").update(canonicalJson({ actionType, targetId, terms })).digest("hex");
}
async function consumeOwnerApproval(
  client: Queryable, actorUserId: string, evidenceId: string,
  actionType: "plan.publish" | "subscription.activate", targetId: string, terms: Record<string, unknown>
): Promise<{ reference: string; approvedBy: string; approvedAt: string }> {
  const digest = termsDigest(actionType, targetId, terms);
  const consumed = await client.query(
    `UPDATE saas_commercial_owner_approvals
        SET status = 'consumed', consumed_by = $2, consumed_at = now()
      WHERE id = $1 AND action_type = $3 AND target_id = $4
        AND terms_sha256 = $5 AND terms_snapshot = $6::jsonb AND status = 'issued'
        AND expires_at > now() AND approved_by <> $2 AND issued_by <> approved_by AND issued_by <> $2
      RETURNING approval_ref, approved_by, approved_at`,
    [evidenceId, actorUserId, actionType, targetId, digest, JSON.stringify(terms)]
  );
  if (!consumed.rows.length) throw new Error("Valid unused owner approval evidence for these exact commercial terms is required");
  const row = consumed.rows[0];
  return { reference: String(row.approval_ref), approvedBy: String(row.approved_by),
    approvedAt: row.approved_at instanceof Date ? row.approved_at.toISOString() : new Date(String(row.approved_at)).toISOString() };
}
const ENTITLEMENT_KEYS: readonly NumericEntitlementKey[] = [
  "ai.period_tokens", "workspaces.max", "users.active.max", "leads.max", "integrations.max"
];
function validatePublishablePlan(input: {
  currency: string | null;
  amountMinor: number | null;
  billingInterval: string | null;
  entitlements: Record<string, unknown>;
}): void {
  if (!input.currency || !/^[A-Z]{3}$/.test(input.currency)) throw new Error("Explicit three-letter currency code is required before publication");
  if (input.amountMinor === null || !Number.isSafeInteger(input.amountMinor) || input.amountMinor < 0) {
    throw new Error("Explicit non-negative amountMinor is required before publication");
  }
  if (input.billingInterval !== "month" && input.billingInterval !== "year") {
    throw new Error("Explicit billing interval is required before publication");
  }
  for (const key of ENTITLEMENT_KEYS) {
    const value = input.entitlements[key];
    if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
      throw new Error(`Explicit non-negative integer entitlement required: ${key}`);
    }
  }
}
function timestampMilliseconds(value: Date | string): number {
  const parsed = value instanceof Date ? value.getTime() : new Date(value).getTime();
  if (!Number.isFinite(parsed)) throw new Error("Invalid persisted subscription timestamp");
  return parsed;
}

function parseEntitlements(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Plan entitlements must be an object");
  return value as Record<string, unknown>;
}

/** Creates an unpublished catalog entry and version 1. No prices or quotas are invented. */
export async function createPlanDraft(input: PlanDraftInput): Promise<{ planId: string; planVersionId: string; version: 1 }> {
  const actorUserId = requiredText(input.actorUserId, "actorUserId");
  const code = requiredText(input.code, "code", 64).toLowerCase();
  const name = requiredText(input.name, "name", 120);
  if (!/^[a-z][a-z0-9_-]{1,63}$/.test(code)) throw new Error("Invalid plan code");
  if (input.currency != null && !/^[A-Z]{3}$/.test(input.currency)) throw new Error("Invalid three-letter currency code");
  if (input.amountMinor != null && (!Number.isSafeInteger(input.amountMinor) || input.amountMinor < 0)) throw new Error("Invalid amountMinor");
  if (input.billingInterval != null && !["month", "year"].includes(input.billingInterval)) throw new Error("Invalid billing interval");
  const entitlements = input.entitlements ?? {};
  parseEntitlements(entitlements);
  const planId = randomUUID();
  const planVersionId = randomUUID();
  await (await readyCommercialStore()).transaction(async (client) => {
    await requirePlatformOperator(client, actorUserId);
    await client.query("INSERT INTO saas_plan_catalog (id, code, name) VALUES ($1, $2, $3)", [planId, code, name]);
    await client.query(
      `INSERT INTO saas_plan_versions
         (id, plan_id, version, status, currency, amount_minor, billing_interval, entitlements)
       VALUES ($1, $2, 1, 'draft', $3, $4, $5, $6::jsonb)`,
      [planVersionId, planId, input.currency ?? null, input.amountMinor ?? null, input.billingInterval ?? null, JSON.stringify(entitlements)]
    );
    await audit(client, actorUserId, null, "saas.plan_version.draft_created", "plan_version", planVersionId, { planCode: code, version: 1 });
  });
  return { planId, planVersionId, version: 1 };
}

/** Drafts alone are editable. A published version must be superseded, never rewritten. */
export async function createPlanVersionDraft(input: {
  actorUserId: string;
  planId: string;
}): Promise<{ planVersionId: string; version: number }> {
  const actorUserId = requiredText(input.actorUserId, "actorUserId");
  const planId = requiredText(input.planId, "planId");
  const planVersionId = randomUUID();
  return (await readyCommercialStore()).transaction(async (client) => {
    await requirePlatformOperator(client, actorUserId);
    const catalog = await client.query("SELECT id FROM saas_plan_catalog WHERE id = $1 FOR UPDATE", [planId]);
    if (!catalog.rows.length) throw new Error("Plan catalog entry not found");
    const latest = await client.query(
      "SELECT COALESCE(MAX(version), 0)::int AS latest_version FROM saas_plan_versions WHERE plan_id = $1",
      [planId]
    );
    const version = Number(latest.rows[0]?.latest_version ?? 0) + 1;
    if (!Number.isSafeInteger(version) || version < 1) throw new Error("Invalid next plan version");
    await client.query(
      "INSERT INTO saas_plan_versions (id, plan_id, version, status, entitlements) VALUES ($1, $2, $3, 'draft', '{}'::jsonb)",
      [planVersionId, planId, version]
    );
    await audit(client, actorUserId, null, "saas.plan_version.draft_created", "plan_version", planVersionId, { planId, version });
    return { planVersionId, version };
  });
}

export async function updatePlanDraft(input: {
  actorUserId: string;
  planVersionId: string;
  currency?: string | null;
  amountMinor?: number | null;
  billingInterval?: "month" | "year" | null;
  entitlements?: Readonly<Record<string, unknown>>;
}): Promise<void> {
  const actorUserId = requiredText(input.actorUserId, "actorUserId");
  const planVersionId = requiredText(input.planVersionId, "planVersionId");
  if (input.currency != null && !/^[A-Z]{3}$/.test(input.currency)) throw new Error("Invalid three-letter currency code");
  if (input.amountMinor != null && (!Number.isSafeInteger(input.amountMinor) || input.amountMinor < 0)) throw new Error("Invalid amountMinor");
  if (input.billingInterval != null && !["month", "year"].includes(input.billingInterval)) throw new Error("Invalid billing interval");
  const entitlements = input.entitlements === undefined ? undefined : parseEntitlements(input.entitlements);
  await (await readyCommercialStore()).transaction(async (client) => {
    await requirePlatformOperator(client, actorUserId);
    const locked = await client.query("SELECT status FROM saas_plan_versions WHERE id = $1 FOR UPDATE", [planVersionId]);
    if (!locked.rows.length) throw new Error("Plan version not found");
    if (locked.rows[0].status !== "draft") throw new Error("Only draft plan versions may be edited");
    await client.query(
      `UPDATE saas_plan_versions
          SET currency = COALESCE($2, currency),
              amount_minor = COALESCE($3, amount_minor),
              billing_interval = COALESCE($4, billing_interval),
              entitlements = COALESCE($5::jsonb, entitlements),
              updated_at = now()
        WHERE id = $1 AND status = 'draft'`,
      [planVersionId, input.currency ?? null, input.amountMinor ?? null, input.billingInterval ?? null,
       entitlements === undefined ? null : JSON.stringify(entitlements)]
    );
    await audit(client, actorUserId, null, "saas.plan_version.draft_updated", "plan_version", planVersionId, {});
  });
}

/** Publication requires complete explicit values and a separate owner approval identity/evidence. */
export async function publishPlanVersion(input: {
  actorUserId: string;
  planVersionId: string;
  approval: OwnerApproval;
}): Promise<void> {
  const actorUserId = requiredText(input.actorUserId, "actorUserId");
  const planVersionId = requiredText(input.planVersionId, "planVersionId");
  const evidenceId = requiredText(input.approval.evidenceId, "owner approval evidence id");
  await (await readyCommercialStore()).transaction(async (client) => {
    await requirePlatformOperator(client, actorUserId);
    const selected = await client.query(
      `SELECT plan_id, version, currency, amount_minor, billing_interval, entitlements, status
         FROM saas_plan_versions WHERE id = $1 FOR UPDATE`,
      [planVersionId]
    );
    if (!selected.rows.length) throw new Error("Plan version not found");
    if (selected.rows[0].status !== "draft") throw new Error("Only draft plan versions may be published");
    const row = selected.rows[0];
    const entitlements = parseEntitlements(row.entitlements);
    const amount = row.amount_minor == null ? null : Number(row.amount_minor);
    validatePublishablePlan({
      currency: row.currency == null ? null : String(row.currency).trim(),
      amountMinor: amount,
      billingInterval: row.billing_interval == null ? null : String(row.billing_interval),
      entitlements
    });
    const approval = await consumeOwnerApproval(client, actorUserId, evidenceId, "plan.publish", planVersionId, {
      planId: String(row.plan_id), version: Number(row.version),
      currency: row.currency == null ? null : String(row.currency).trim(),
      amountMinor: amount, billingInterval: row.billing_interval == null ? null : String(row.billing_interval), entitlements
    });
    await client.query(
      `UPDATE saas_plan_versions
          SET status = 'published', owner_approval_ref = $2, owner_approved_by = $3,
              published_by = $4, owner_approved_at = $5, owner_approval_evidence_id = $6,
              published_at = now(), updated_at = now()
        WHERE id = $1 AND status = 'draft'`,
      [planVersionId, approval.reference, approval.approvedBy, actorUserId, approval.approvedAt, evidenceId]
    );
    await audit(client, actorUserId, null, "saas.plan_version.published", "plan_version", planVersionId, {
      ownerApprovalReference: approval.reference, ownerApprovedBy: approval.approvedBy, ownerApprovalEvidenceId: evidenceId
    });
  });
}

export async function retirePlanVersion(input: {
  actorUserId: string;
  planVersionId: string;
  reasonReference: string;
}): Promise<void> {
  const actorUserId = requiredText(input.actorUserId, "actorUserId");
  const planVersionId = requiredText(input.planVersionId, "planVersionId");
  const reasonReference = requiredText(input.reasonReference, "reasonReference");
  await (await readyCommercialStore()).transaction(async (client) => {
    await requirePlatformOperator(client, actorUserId);
    const selected = await client.query(
      "SELECT status FROM saas_plan_versions WHERE id = $1 FOR UPDATE",
      [planVersionId]
    );
    if (!selected.rows.length || selected.rows[0].status !== "published") throw new Error("Published plan version not found");
    const inUse = await client.query(
      "SELECT count(*)::int AS count FROM saas_tenant_subscriptions WHERE plan_version_id = $1 AND status IN ('pending_activation', 'active', 'pending_change')",
      [planVersionId]
    );
    if (Number(inUse.rows[0]?.count ?? 0) > 0) {
      throw new Error("Cannot retire a plan version assigned to a current subscription");
    }
    await client.query(
      "UPDATE saas_plan_versions SET status = 'retired', retired_at = now(), updated_at = now() WHERE id = $1 AND status = 'published'",
      [planVersionId]
    );
    await audit(client, actorUserId, null, "saas.plan_version.retired", "plan_version", planVersionId, { reasonReference });
  });
}

/** Assigns a published plan as pending_activation. It never charges or activates payment. */
export async function assignTenantSubscription(input: {
  actorUserId: string;
  tenantId: string;
  planVersionId: string;
  periodStart: string;
  periodEnd: string;
  idempotencyKey: string;
}): Promise<{ subscriptionId: string; status: "pending_activation" | "active" | "pending_change" | "cancelled"; replayed: boolean }> {
  const actorUserId = requiredText(input.actorUserId, "actorUserId");
  const tenantId = requiredText(input.tenantId, "tenantId");
  const planVersionId = requiredText(input.planVersionId, "planVersionId");
  const idempotencyKey = validateBillingIdempotencyKey(input.idempotencyKey);
  const start = new Date(input.periodStart), end = new Date(input.periodEnd);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) throw new Error("Invalid subscription period");
  const subscriptionId = randomUUID();
  return (await readyCommercialStore()).transaction(async (client) => {
    await requirePlatformOperator(client, actorUserId);
    const tenant = await client.query("SELECT status FROM saas_tenants WHERE id = $1 FOR UPDATE", [tenantId]);
    if (!tenant.rows.length || tenant.rows[0].status !== "active") throw new Error("Active Tenant required for subscription assignment");
    const existing = await client.query(
      "SELECT id, plan_version_id, period_start, period_end, status FROM saas_tenant_subscriptions WHERE tenant_id = $1 AND idempotency_key = $2 FOR UPDATE",
      [tenantId, idempotencyKey]
    );
    if (existing.rows.length) {
      const row = existing.rows[0];
      if (String(row.plan_version_id) !== planVersionId ||
          timestampMilliseconds(row.period_start as Date | string) !== start.getTime() ||
          timestampMilliseconds(row.period_end as Date | string) !== end.getTime()) {
        throw new Error("Subscription idempotency key conflict");
      }
      return { subscriptionId: String(row.id), status: String(row.status) as "pending_activation" | "active" | "pending_change" | "cancelled", replayed: true };
    }
    const plan = await client.query(
      `SELECT p.status FROM saas_plan_versions p
        JOIN saas_commercial_owner_approvals pa
          ON pa.id = p.owner_approval_evidence_id AND pa.action_type = 'plan.publish'
         AND pa.target_id = p.id::text AND pa.status = 'consumed'
         AND pa.consumed_by = p.published_by AND pa.approved_by = p.owner_approved_by
         AND pa.approval_ref = p.owner_approval_ref AND pa.approved_at = p.owner_approved_at
         AND pa.terms_snapshot = jsonb_build_object(
           'planId', p.plan_id::text, 'version', p.version, 'currency', btrim(p.currency),
           'amountMinor', p.amount_minor, 'billingInterval', p.billing_interval, 'entitlements', p.entitlements
         )
       WHERE p.id = $1 AND p.status = 'published' FOR SHARE OF p`,
      [planVersionId]
    );
    if (!plan.rows.length) throw new Error("Published plan version with valid owner approval evidence required");
    await client.query(
      `INSERT INTO saas_tenant_subscriptions
         (id, tenant_id, plan_version_id, status, period_start, period_end, idempotency_key, created_by)
       VALUES ($1, $2, $3, 'pending_activation', $4, $5, $6, $7)`,
      [subscriptionId, tenantId, planVersionId, start.toISOString(), end.toISOString(), idempotencyKey, actorUserId]
    );
    await audit(client, actorUserId, tenantId, "saas.subscription.pending_activation", "subscription", subscriptionId, {
      planVersionId, periodStart: start.toISOString(), periodEnd: end.toISOString(), paymentProvider: "not_configured"
    });
    return { subscriptionId, status: "pending_activation" as const, replayed: false };
  });
}

/** Manual commercial activation requires separate owner evidence; this is not a payment callback. */
export async function activateTenantSubscription(input: {
  actorUserId: string;
  subscriptionId: string;
  approval: OwnerApproval;
}): Promise<void> {
  const actorUserId = requiredText(input.actorUserId, "actorUserId");
  const subscriptionId = requiredText(input.subscriptionId, "subscriptionId");
  const evidenceId = requiredText(input.approval.evidenceId, "owner approval evidence id");
  await (await readyCommercialStore()).transaction(async (client) => {
    await requirePlatformOperator(client, actorUserId);
    const locked = await client.query(
      `SELECT s.tenant_id, s.plan_version_id, s.period_start, s.period_end
         FROM saas_tenant_subscriptions s
         JOIN saas_tenants t ON t.id = s.tenant_id AND t.status = 'active'
         JOIN saas_plan_versions p ON p.id = s.plan_version_id AND p.status = 'published'
         JOIN saas_commercial_owner_approvals pa
           ON pa.id = p.owner_approval_evidence_id AND pa.action_type = 'plan.publish'
          AND pa.target_id = p.id::text AND pa.status = 'consumed'
          AND pa.consumed_by = p.published_by AND pa.approved_by = p.owner_approved_by
          AND pa.approval_ref = p.owner_approval_ref AND pa.approved_at = p.owner_approved_at
          AND pa.terms_snapshot = jsonb_build_object(
            'planId', p.plan_id::text, 'version', p.version, 'currency', btrim(p.currency),
            'amountMinor', p.amount_minor, 'billingInterval', p.billing_interval, 'entitlements', p.entitlements
          )
        WHERE s.id = $1 AND s.status = 'pending_activation'
        FOR UPDATE OF s, t`,
      [subscriptionId]
    );
    if (!locked.rows.length) throw new Error("Pending subscription, active Tenant and published plan version required");
    const lockedRow = locked.rows[0];
    const periodStart = lockedRow.period_start instanceof Date ? lockedRow.period_start.toISOString() : new Date(String(lockedRow.period_start)).toISOString();
    const periodEnd = lockedRow.period_end instanceof Date ? lockedRow.period_end.toISOString() : new Date(String(lockedRow.period_end)).toISOString();
    const approval = await consumeOwnerApproval(client, actorUserId, evidenceId, "subscription.activate", subscriptionId, {
      tenantId: String(lockedRow.tenant_id), planVersionId: String(lockedRow.plan_version_id), periodStart, periodEnd
    });
    const result = await client.query(
      `UPDATE saas_tenant_subscriptions s
          SET status = 'active', activation_approval_ref = $2, activation_actor_user_id = $3,
              activation_approved_by = $4, activation_approved_at = $5,
              activation_approval_evidence_id = $6, updated_at = now()
         FROM saas_plan_versions p, saas_tenants t
        WHERE s.id = $1 AND s.status = 'pending_activation'
          AND p.id = s.plan_version_id AND p.status = 'published'
          AND t.id = s.tenant_id AND t.status = 'active'
        RETURNING s.tenant_id, s.plan_version_id`,
      [subscriptionId, approval.reference, actorUserId, approval.approvedBy, approval.approvedAt, evidenceId]
    );
    if (!result.rows.length) throw new Error("Pending subscription or published plan version not found");
    const tenantId = String(result.rows[0].tenant_id);
    await audit(client, actorUserId, tenantId, "saas.subscription.activated", "subscription", subscriptionId, {
      planVersionId: String(result.rows[0].plan_version_id),
      ownerApprovalReference: approval.reference,
      ownerApprovedBy: approval.approvedBy,
      ownerApprovalEvidenceId: evidenceId,
      activationMode: "manual_owner_approval_no_payment"
    });
  });
}

export async function cancelTenantSubscription(input: {
  actorUserId: string;
  subscriptionId: string;
  reasonReference: string;
}): Promise<void> {
  const actorUserId = requiredText(input.actorUserId, "actorUserId");
  const subscriptionId = requiredText(input.subscriptionId, "subscriptionId");
  const reasonReference = requiredText(input.reasonReference, "reasonReference");
  await (await readyCommercialStore()).transaction(async (client) => {
    await requirePlatformOperator(client, actorUserId);
    const result = await client.query(
      `UPDATE saas_tenant_subscriptions SET status = 'cancelled', updated_at = now()
        WHERE id = $1 AND status IN ('pending_activation', 'active', 'pending_change')
        RETURNING tenant_id`,
      [subscriptionId]
    );
    if (!result.rows.length) throw new Error("Current subscription not found");
    await audit(client, actorUserId, String(result.rows[0].tenant_id), "saas.subscription.cancelled", "subscription", subscriptionId, { reasonReference });
  });
}

/** Persisted entitlement lookup. Missing or non-active subscriptions always deny. */
export async function evaluateTenantEntitlement(input: {
  tenantId: string;
  key: NumericEntitlementKey;
  used: number;
  requested?: number;
  now?: Date;
}): Promise<EntitlementDecision> {
  const tenantId = requiredText(input.tenantId, "tenantId");
  const store = await readyCommercialStore();
  const result = await store.query(
    `SELECT s.tenant_id, s.plan_version_id, s.status AS subscription_status,
            s.period_start, s.period_end, p.id AS version_id, p.plan_id,
            p.version, p.status AS plan_status, p.entitlements
       FROM saas_tenant_subscriptions s
       JOIN saas_tenants t ON t.id = s.tenant_id AND t.status = 'active'
       JOIN saas_plan_versions p ON p.id = s.plan_version_id
       JOIN saas_commercial_owner_approvals pa
         ON pa.id = p.owner_approval_evidence_id AND pa.action_type = 'plan.publish'
        AND pa.target_id = p.id::text AND pa.status = 'consumed'
        AND pa.consumed_by = p.published_by AND pa.approved_by = p.owner_approved_by
        AND pa.approval_ref = p.owner_approval_ref AND pa.approved_at = p.owner_approved_at
        AND pa.terms_snapshot = jsonb_build_object(
          'planId', p.plan_id::text, 'version', p.version, 'currency', btrim(p.currency),
          'amountMinor', p.amount_minor, 'billingInterval', p.billing_interval, 'entitlements', p.entitlements
        )
       JOIN saas_commercial_owner_approvals sa
         ON sa.id = s.activation_approval_evidence_id AND sa.action_type = 'subscription.activate'
        AND sa.target_id = s.id::text AND sa.status = 'consumed'
        AND sa.consumed_by = s.activation_actor_user_id AND sa.approved_by = s.activation_approved_by
        AND sa.approval_ref = s.activation_approval_ref AND sa.approved_at = s.activation_approved_at
        AND sa.terms_snapshot = jsonb_build_object(
          'tenantId', s.tenant_id::text, 'planVersionId', s.plan_version_id::text,
          'periodStart', to_char(s.period_start AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
          'periodEnd', to_char(s.period_end AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
        )
      WHERE s.tenant_id = $1
        AND s.status IN ('pending_activation', 'active', 'pending_change')
      ORDER BY s.created_at DESC
      LIMIT 1`,
    [tenantId]
  );
  if (!result.rows.length) {
    return evaluateNumericEntitlement({ subscription: null, planVersion: null, key: input.key, used: input.used, requested: input.requested, now: input.now });
  }
  const row = result.rows[0];
  const planVersion: PlanVersionSnapshot = {
    id: String(row.version_id),
    planId: String(row.plan_id),
    version: Number(row.version),
    status: row.plan_status as PlanVersionSnapshot["status"],
    entitlements: parseEntitlements(row.entitlements)
  };
  const subscription: SubscriptionSnapshot = {
    tenantId: String(row.tenant_id),
    planVersionId: String(row.plan_version_id),
    status: row.subscription_status as SubscriptionSnapshot["status"],
    periodStart: row.period_start as Date | string,
    periodEnd: row.period_end as Date | string
  };
  return evaluateNumericEntitlement({
    subscription, planVersion, key: input.key, used: input.used, requested: input.requested, now: input.now
  });
}
