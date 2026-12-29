import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Pool } from "pg";
import { createHash, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migratePostgres } from "@/lib/server/storage/pg-migrations";
import { assertPgSafeHarness } from "@/lib/server/storage/pg-safe-harness";

const adminUrl = process.env.TXCORE_TEST_MIGRATION_URL;
if (process.env.AIWS_PG_LIVE_REQUIRED === "1" && !adminUrl) {
  throw new Error("AIWS_PG_LIVE_REQUIRED=1, but TXCORE_TEST_MIGRATION_URL is missing");
}
const enabled = Boolean(adminUrl);
function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(",")}}`;
}
async function issueApproval(input: {
  pool: Pool; actionType: "plan.publish" | "subscription.activate"; targetId: string;
  terms: Record<string, unknown>; approvedBy: string; issuedBy: string; approvalRef: string;
}): Promise<string> {
  const id = randomUUID();
  await input.pool.query(
    "INSERT INTO saas_platform_operator_grants (user_id, status, granted_by) VALUES ($1, 'active', 'w4-test-fixture') ON CONFLICT (user_id) DO NOTHING",
    [input.issuedBy]
  );
  const digest = createHash("sha256").update(canonicalJson({
    actionType: input.actionType, targetId: input.targetId, terms: input.terms
  })).digest("hex");
  await input.pool.query(
    `INSERT INTO saas_commercial_owner_approvals
       (id, action_type, target_id, terms_sha256, terms_snapshot, approval_ref, approved_by, identity_evidence_ref,
        approved_at, issued_by, expires_at)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, 'synthetic-owner-identity-evidence', date_trunc('milliseconds', now()), $8, now() + interval '1 day')`,
    [id, input.actionType, input.targetId, digest, JSON.stringify(input.terms), input.approvalRef, input.approvedBy, input.issuedBy]
  );
  return id;
}



describe.skipIf(!enabled)("W-4.9 plan catalog and subscription runtime — live PostgreSQL", () => {
  let pool: Pool;
  let dataDir = "";
  let createDraft: typeof import("@/lib/server/saas/commercial-runtime").createPlanDraft;
  let listPublishedPlans: typeof import("@/lib/server/saas/commercial-runtime").listPublishedPlanVersions;
  let updateDraft: typeof import("@/lib/server/saas/commercial-runtime").updatePlanDraft;
  let publishPlan: typeof import("@/lib/server/saas/commercial-runtime").publishPlanVersion;
  let createVersionDraft: typeof import("@/lib/server/saas/commercial-runtime").createPlanVersionDraft;
  let assignSubscription: typeof import("@/lib/server/saas/commercial-runtime").assignTenantSubscription;
  let activateSubscription: typeof import("@/lib/server/saas/commercial-runtime").activateTenantSubscription;
  let cancelSubscription: typeof import("@/lib/server/saas/commercial-runtime").cancelTenantSubscription;
  let retirePlan: typeof import("@/lib/server/saas/commercial-runtime").retirePlanVersion;
  let evaluateEntitlement: typeof import("@/lib/server/saas/commercial-runtime").evaluateTenantEntitlement;

  beforeAll(async () => {
    pool = new Pool({ connectionString: adminUrl, max: 8 });
    await assertPgSafeHarness(pool, adminUrl!, "saas-commercial-runtime", "migrator");
    await migratePostgres(pool);
    process.env.AIWS_DB_DRIVER = "postgres";
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL!;
    dataDir = mkdtempSync(join(tmpdir(), "aiws-w4-commercial-"));
    process.env.AIWS_DATA_DIR = dataDir;
    const runtime = await import("@/lib/server/saas/commercial-runtime");
    createDraft = runtime.createPlanDraft;
    listPublishedPlans = runtime.listPublishedPlanVersions;
    updateDraft = runtime.updatePlanDraft;
    publishPlan = runtime.publishPlanVersion;
    createVersionDraft = runtime.createPlanVersionDraft;
    assignSubscription = runtime.assignTenantSubscription;
    activateSubscription = runtime.activateTenantSubscription;
    cancelSubscription = runtime.cancelTenantSubscription;
    retirePlan = runtime.retirePlanVersion;
    evaluateEntitlement = runtime.evaluateTenantEntitlement;
  });

  afterAll(async () => {
    if (pool) await pool.end();
    if (dataDir) rmSync(dataDir, { recursive: true, force: true });
  });

  it("keeps plans unpublished until explicit values and separate owner approval; enforces immutable versions", async () => {
    const operatorId = "w4-commercial-operator-" + randomUUID();
    const ownerId = "w4-commercial-owner-" + randomUUID();
    const tenantId = randomUUID();
    await pool.query(
      "INSERT INTO saas_platform_operator_grants (user_id, status, granted_by) VALUES ($1, 'active', $2)",
      [operatorId, "w4-ci-owner-approval"]
    );
    await pool.query(
      "INSERT INTO saas_tenants (id, name, status, generation_epoch) VALUES ($1, 'Synthetic Commercial Tenant', 'active', 1)",
      [tenantId]
    );
    const emptyCatalog = await pool.query("SELECT count(*)::int AS count FROM saas_plan_catalog");
    expect(emptyCatalog.rows[0].count).toBe(0);
    await expect(listPublishedPlans()).resolves.toEqual([]);

    const draft = await createDraft({ actorUserId: operatorId, code: "w49-test-" + randomUUID().slice(0, 8), name: "Synthetic Test Plan" });
    await expect(pool.query(
      "UPDATE saas_plan_versions SET status = 'published', published_at = now() WHERE id = $1",
      [draft.planVersionId]
    )).rejects.toMatchObject({ code: "55000" });
    await expect(pool.query(
      `UPDATE saas_plan_versions
          SET status = 'published', currency = 'USD', amount_minor = 0, billing_interval = 'month',
              entitlements = '{"ai.period_tokens":"10000","workspaces.max":"3","users.active.max":"5","leads.max":"100","integrations.max":"2"}'::jsonb,
              owner_approval_ref = 'synthetic-invalid', owner_approved_by = $2, published_by = $3,
              owner_approved_at = now(), published_at = now()
        WHERE id = $1`,
      [draft.planVersionId, ownerId, operatorId]
    )).rejects.toMatchObject({ code: "55000" });
    await expect(publishPlan({
      actorUserId: operatorId,
      planVersionId: draft.planVersionId,
      approval: { evidenceId: randomUUID() }
    })).rejects.toThrow("Explicit three-letter currency code");

    const entitlements = {
      "ai.period_tokens": 10000,
      "workspaces.max": 3,
      "users.active.max": 5,
      "leads.max": 100,
      "integrations.max": 2
    };
    await updateDraft({
      actorUserId: operatorId,
      planVersionId: draft.planVersionId,
      currency: "USD",
      amountMinor: 0,
      billingInterval: "month",
      entitlements
    });
    const planTerms = { planId: draft.planId, version: 1, currency: "USD", amountMinor: 0,
      billingInterval: "month", entitlements };
    const issuerIsExecutorEvidence = await issueApproval({
      pool, actionType: "plan.publish", targetId: draft.planVersionId, terms: planTerms,
      approvedBy: ownerId, issuedBy: operatorId, approvalRef: "issuer-is-executor-" + randomUUID()
    });
    await expect(publishPlan({ actorUserId: operatorId, planVersionId: draft.planVersionId,
      approval: { evidenceId: issuerIsExecutorEvidence } })).rejects.toThrow("Valid unused owner approval evidence");
    const wrongTermsApproval = await issueApproval({
      pool, actionType: "plan.publish", targetId: draft.planVersionId,
      terms: { ...planTerms, amountMinor: 1 }, approvedBy: ownerId,
      issuedBy: "w4-ci-issuer-" + randomUUID(), approvalRef: "wrong-terms-" + randomUUID()
    });
    await expect(publishPlan({ actorUserId: operatorId, planVersionId: draft.planVersionId,
      approval: { evidenceId: wrongTermsApproval } })).rejects.toThrow("Valid unused owner approval evidence");
    const planApprovalId = await issueApproval({
      pool, actionType: "plan.publish", targetId: draft.planVersionId, terms: planTerms,
      approvedBy: ownerId, issuedBy: "w4-ci-issuer-" + randomUUID(), approvalRef: "owner-approval-" + randomUUID()
    });
    await publishPlan({ actorUserId: operatorId, planVersionId: draft.planVersionId,
      approval: { evidenceId: planApprovalId } });
    const consumedPlanApproval = await pool.query("SELECT status, consumed_by FROM saas_commercial_owner_approvals WHERE id = $1", [planApprovalId]);
    expect(consumedPlanApproval.rows).toEqual([{ status: "consumed", consumed_by: operatorId }]);
    const published = await pool.query(
      "SELECT status, currency, amount_minor, owner_approval_ref, published_by, owner_approval_evidence_id FROM saas_plan_versions WHERE id = $1",
      [draft.planVersionId]
    );
    expect(published.rows).toEqual([{ status: "published", currency: "USD", amount_minor: "0", owner_approval_ref: expect.any(String), published_by: operatorId, owner_approval_evidence_id: planApprovalId }]);
    const publishedCatalog = await listPublishedPlans();
    expect(publishedCatalog).toHaveLength(1);
    expect(publishedCatalog[0]).toMatchObject({
      planId: draft.planId,
      planVersionId: draft.planVersionId,
      version: 1,
      currency: "USD",
      amountMinor: 0,
      billingInterval: "month"
    });

    await expect(pool.query(
      "UPDATE saas_plan_versions SET entitlements = '{}'::jsonb WHERE id = $1",
      [draft.planVersionId]
    )).rejects.toMatchObject({ code: "55000" });
    await expect(pool.query(
      "DELETE FROM saas_plan_versions WHERE id = $1",
      [draft.planVersionId]
    )).rejects.toMatchObject({ code: "55000" });

    const nextVersion = await createVersionDraft({ actorUserId: operatorId, planId: draft.planId });
    expect(nextVersion.version).toBe(2);
    const second = await pool.query(
      "SELECT status FROM saas_plan_versions WHERE id = $1",
      [nextVersion.planVersionId]
    );
    expect(second.rows).toEqual([{ status: "draft" }]);

    const periodStart = new Date(Date.now() - 60_000).toISOString();
    const periodEnd = new Date(Date.now() + 60 * 60_000).toISOString();
    const assigned = await assignSubscription({
      actorUserId: operatorId,
      tenantId,
      planVersionId: draft.planVersionId,
      periodStart,
      periodEnd,
      idempotencyKey: "w49-subscription-" + randomUUID()
    });
    expect(assigned.status).toBe("pending_activation");
    expect(assigned.replayed).toBe(false);
    await expect(pool.query(
      `INSERT INTO saas_tenant_subscriptions
         (id, tenant_id, plan_version_id, status, period_start, period_end, idempotency_key, created_by)
       VALUES ($1, $2, $3, 'active', $4, $5, $6, $7)`,
      [randomUUID(), tenantId, draft.planVersionId, periodStart, periodEnd, "direct-active-" + randomUUID(), operatorId]
    )).rejects.toMatchObject({ code: "55000" });

    const deniedPending = await evaluateEntitlement({ tenantId, key: "ai.period_tokens", used: 0, now: new Date() });
    expect(deniedPending).toMatchObject({ allowed: false, code: "subscription_inactive" });

    const subscriptionRow = (await pool.query(
      "SELECT tenant_id, plan_version_id, period_start, period_end FROM saas_tenant_subscriptions WHERE id = $1", [assigned.subscriptionId]
    )).rows[0];
    const subscriptionTerms = {
      tenantId: String(subscriptionRow.tenant_id), planVersionId: String(subscriptionRow.plan_version_id),
      periodStart: (subscriptionRow.period_start as Date).toISOString(), periodEnd: (subscriptionRow.period_end as Date).toISOString()
    };
    const subscriptionApprovalId = await issueApproval({
      pool, actionType: "subscription.activate", targetId: assigned.subscriptionId, terms: subscriptionTerms,
      approvedBy: ownerId, issuedBy: "w4-ci-issuer-" + randomUUID(), approvalRef: "subscription-owner-approval-" + randomUUID()
    });
    await activateSubscription({ actorUserId: operatorId, subscriptionId: assigned.subscriptionId,
      approval: { evidenceId: subscriptionApprovalId } });
    const consumedSubscriptionApproval = await pool.query("SELECT status, consumed_by FROM saas_commercial_owner_approvals WHERE id = $1", [subscriptionApprovalId]);
    expect(consumedSubscriptionApproval.rows).toEqual([{ status: "consumed", consumed_by: operatorId }]);
    const approvalEvidence = await pool.query(
      "SELECT activation_approval_ref, activation_actor_user_id, activation_approved_by, activation_approved_at, activation_approval_evidence_id FROM saas_tenant_subscriptions WHERE id = $1",
      [assigned.subscriptionId]
    );
    expect(approvalEvidence.rows[0]).toMatchObject({
      activation_approval_ref: expect.any(String),
      activation_actor_user_id: operatorId,
      activation_approved_by: ownerId,
      activation_approval_evidence_id: subscriptionApprovalId
    });
    expect(approvalEvidence.rows[0].activation_approved_at).toBeInstanceOf(Date);
    const replay = await assignSubscription({
      actorUserId: operatorId,
      tenantId,
      planVersionId: draft.planVersionId,
      periodStart,
      periodEnd,
      idempotencyKey: (await pool.query(
        "SELECT idempotency_key FROM saas_tenant_subscriptions WHERE id = $1",
        [assigned.subscriptionId]
      )).rows[0].idempotency_key as string
    });
    expect(replay).toMatchObject({ subscriptionId: assigned.subscriptionId, status: "active", replayed: true });
    await expect(assignSubscription({
      actorUserId: operatorId,
      tenantId,
      planVersionId: draft.planVersionId,
      periodStart: new Date(new Date(periodStart).getTime() + 1000).toISOString(),
      periodEnd,
      idempotencyKey: (await pool.query(
        "SELECT idempotency_key FROM saas_tenant_subscriptions WHERE id = $1",
        [assigned.subscriptionId]
      )).rows[0].idempotency_key as string
    })).rejects.toThrow("Subscription idempotency key conflict");
    await expect(pool.query(
      "UPDATE saas_tenant_subscriptions SET period_end = period_end + interval '1 day' WHERE id = $1",
      [assigned.subscriptionId]
    )).rejects.toMatchObject({ code: "55000" });
    await expect(assignSubscription({
      actorUserId: operatorId,
      tenantId,
      planVersionId: draft.planVersionId,
      periodStart,
      periodEnd: new Date(new Date(periodEnd).getTime() + 1000).toISOString(),
      idempotencyKey: (await pool.query(
        "SELECT idempotency_key FROM saas_tenant_subscriptions WHERE id = $1",
        [assigned.subscriptionId]
      )).rows[0].idempotency_key as string
    })).rejects.toThrow("Subscription idempotency key conflict");

    const allowed = await evaluateEntitlement({ tenantId, key: "ai.period_tokens", used: 100, requested: 5, now: new Date() });
    expect(allowed).toEqual({ allowed: true, limit: 10000, used: 100, remaining: 9895 });

    await expect(retirePlan({
      actorUserId: operatorId,
      planVersionId: draft.planVersionId,
      reasonReference: "test-retirement"
    })).rejects.toThrow("assigned to a current subscription");

    await cancelSubscription({
      actorUserId: operatorId,
      subscriptionId: assigned.subscriptionId,
      reasonReference: "test-cancellation"
    });
    await retirePlan({
      actorUserId: operatorId,
      planVersionId: draft.planVersionId,
      reasonReference: "test-retirement-after-cancellation"
    });
    await expect(listPublishedPlans()).resolves.toEqual([]);
    const deniedCancelled = await evaluateEntitlement({ tenantId, key: "ai.period_tokens", used: 0, now: new Date() });
    expect(deniedCancelled).toMatchObject({ allowed: false, code: "subscription_inactive" });

    const actions = await pool.query(
      "SELECT action FROM saas_control_plane_audit WHERE tenant_id = $1 ORDER BY action",
      [tenantId]
    );
    expect(actions.rows.map((row) => row.action)).toEqual([
      "saas.subscription.activated",
      "saas.subscription.cancelled",
      "saas.subscription.pending_activation"
    ]);
  });

  it("denies owner-approval evidence issuance without an active Platform Operator grant", async () => {
    await expect(pool.query(
      `INSERT INTO saas_commercial_owner_approvals
         (id, action_type, target_id, terms_sha256, terms_snapshot, approval_ref, approved_by, identity_evidence_ref,
          approved_at, issued_by, expires_at)
       VALUES ($1, 'plan.publish', $2, repeat('a', 64), '{}'::jsonb, $3, $4, 'unverified', date_trunc('milliseconds', now()), $5, now() + interval '1 hour')`,
      [randomUUID(), randomUUID(), "no-grant-" + randomUUID(), "owner-" + randomUUID(), "ungranted-issuer-" + randomUUID()]
    )).rejects.toMatchObject({ code: "42501" });
  });

  it("denies entitlement lookup without an active Tenant subscription", async () => {
    const tenantId = randomUUID();
    await pool.query(
      "INSERT INTO saas_tenants (id, name, status, generation_epoch) VALUES ($1, 'No Subscription Tenant', 'active', 1)",
      [tenantId]
    );
    const decision = await evaluateEntitlement({ tenantId, key: "workspaces.max", used: 0 });
    expect(decision).toMatchObject({ allowed: false, code: "subscription_inactive" });
  });
});
