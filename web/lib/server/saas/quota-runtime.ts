import { evaluateNumericEntitlement, type EntitlementDecision, type NumericEntitlementKey } from "./entitlements";

export type TenantResourceQuotaKey = Exclude<NumericEntitlementKey, "ai.period_tokens">;

export interface QuotaQueryResult {
  rows: Record<string, unknown>[];
  rowCount?: number | null;
}
export interface QuotaQueryable {
  query(sql: string, values?: unknown[]): Promise<QuotaQueryResult>;
}

export class TenantQuotaError extends Error {
  readonly code: "quota_exceeded" | "quota_unavailable";
  constructor(code: "quota_exceeded" | "quota_unavailable", message: string) {
    super(message);
    this.name = "TenantQuotaError";
    this.code = code;
  }
}

/** Capacity arithmetic is deliberately strict and does not invent an entitlement. */
export function assertQuotaCapacity(input: { limit: number; used: number; requested?: number }): void {
  const { limit, used } = input;
  const requested = input.requested ?? 1;
  if (![limit, used, requested].every(Number.isSafeInteger) || limit < 0 || used < 0 || requested <= 0) {
    throw new TenantQuotaError("quota_unavailable", "Quota values are invalid");
  }
  if (!Number.isSafeInteger(used + requested)) {
    throw new TenantQuotaError("quota_unavailable", "Quota arithmetic exceeds safe integer precision");
  }
  if (used + requested > limit) {
    throw new TenantQuotaError("quota_exceeded", "Tenant resource quota exceeded");
  }
}

/**
 * Must be called inside the same PostgreSQL transaction as the resource insert.
 * It locks the Tenant row, counts authoritative Tenant-scoped records, and evaluates
 * only the current active subscription and its published owner-approved plan.
 */
export async function assertTenantResourceQuota(
  client: QuotaQueryable,
  tenantId: string,
  key: TenantResourceQuotaKey,
  requested = 1,
  now = new Date()
): Promise<EntitlementDecision> {
  const tenant = await client.query(
    "SELECT id FROM saas_tenants WHERE id = $1 AND status = 'active' FOR UPDATE",
    [tenantId]
  );
  if (!tenant.rows.length) throw new TenantQuotaError("quota_unavailable", "Active Tenant is required for quota evaluation");

  let usageSql: string;
  switch (key) {
    case "workspaces.max":
      usageSql = "SELECT count(*)::bigint AS used FROM saas_tenant_workspaces WHERE tenant_id = $1 AND mapping_state = 'approved'";
      break;
    case "users.active.max":
      usageSql = "SELECT count(*)::bigint AS used FROM saas_tenant_memberships WHERE tenant_id = $1 AND status = 'active'";
      break;
    case "leads.max":
      usageSql = "SELECT count(*)::bigint AS used FROM leads l JOIN saas_tenant_workspaces tw ON tw.workspace_id = l.workspace_id WHERE tw.tenant_id = $1 AND tw.mapping_state = 'approved'";
      break;
    case "integrations.max":
      usageSql = "SELECT count(*)::bigint AS used FROM saas_tenant_integrations WHERE tenant_id = $1 AND status = 'active'";
      break;
    default:
      throw new TenantQuotaError("quota_unavailable", "Unsupported Tenant quota key");
  }
  const usage = await client.query(usageSql, [tenantId]);
  const used = Number(usage.rows[0]?.used);
  if (!Number.isSafeInteger(used) || used < 0) {
    throw new TenantQuotaError("quota_unavailable", "Tenant resource usage could not be verified");
  }

  const commercial = await client.query(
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
      WHERE s.tenant_id = $1 AND s.status = 'active' AND p.status = 'published'
      ORDER BY s.created_at DESC LIMIT 1 FOR SHARE OF s, p`,
    [tenantId]
  );
  if (!commercial.rows.length) {
    // No active subscription/plan is a fail-closed state; narrow the
    // discriminated union before accessing its failure-only code.
    const decision = evaluateNumericEntitlement({
      subscription: null, planVersion: null, key, used, requested, now
    });
    const reason = decision.allowed ? "subscription_state_unavailable" : decision.code;
    throw new TenantQuotaError("quota_unavailable", reason);
  }
  const row = commercial.rows[0];
  const decision = evaluateNumericEntitlement({
    subscription: {
      tenantId: String(row.tenant_id), planVersionId: String(row.plan_version_id),
      status: row.subscription_status as "active",
      periodStart: row.period_start as Date | string, periodEnd: row.period_end as Date | string
    },
    planVersion: {
      id: String(row.version_id), planId: String(row.plan_id), version: Number(row.version),
      status: row.plan_status as "published", entitlements: (row.entitlements ?? {}) as Record<string, unknown>
    },
    key, used, requested, now
  });
  if (!decision.allowed) {
    throw new TenantQuotaError(decision.code === "limit_exceeded" ? "quota_exceeded" : "quota_unavailable", decision.code);
  }
  return decision;
}
