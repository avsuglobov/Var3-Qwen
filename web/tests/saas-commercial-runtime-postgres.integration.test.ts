import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Pool } from "pg";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migratePostgres } from "@/lib/server/storage/pg-migrations";

const adminUrl = process.env.TXCORE_TEST_ADMIN_URL;
const enabled = Boolean(adminUrl);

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
    await migratePostgres(pool);
    process.env.AIWS_DB_DRIVER = "postgres";
    process.env.DATABASE_URL = adminUrl!;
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
    )).rejects.toMatchObject({ code: "23514" });
    await expect(pool.query(
      `UPDATE saas_plan_versions
          SET status = 'published', currency = 'USD', amount_minor = 0, billing_interval = 'month',
              entitlements = '{"ai.period_tokens":"10000","workspaces.max":"3","users.active.max":"5","leads.max":"100","integrations.max":"2"}'::jsonb,
              owner_approval_ref = 'synthetic-invalid', owner_approved_by = $2, published_by = $3,
              owner_approved_at = now(), published_at = now()
        WHERE id = $1`,
      [draft.planVersionId, ownerId, operatorId]
    )).rejects.toMatchObject({ code: "23514" });
    await expect(publishPlan({
      actorUserId: operatorId,
      planVersionId: draft.planVersionId,
      approval: { reference: "not-yet-approved", approvedBy: ownerId, approvedAt: new Date(Date.now() - 1000).toISOString() }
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
    await expect(publishPlan({
      actorUserId: operatorId,
      planVersionId: draft.planVersionId,
      approval: { reference: "owner-approval-1", approvedBy: operatorId, approvedAt: new Date(Date.now() - 1000).toISOString() }
    })).rejects.toThrow("must be distinct");

    await publishPlan({
      actorUserId: operatorId,
      planVersionId: draft.planVersionId,
      approval: { reference: "owner-approval-1", approvedBy: ownerId, approvedAt: new Date(Date.now() - 1000).toISOString() }
    });
    const published = await pool.query(
      "SELECT status, currency, amount_minor, owner_approval_ref, published_by FROM saas_plan_versions WHERE id = $1",
      [draft.planVersionId]
    );
    expect(published.rows).toEqual([{ status: "published", currency: "USD", amount_minor: "0", owner_approval_ref: "owner-approval-1", published_by: operatorId }]);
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

    const approval = {
      reference: "subscription-owner-approval-1",
      approvedBy: ownerId,
      approvedAt: new Date(Date.now() - 1000).toISOString()
    };
    await activateSubscription({ actorUserId: operatorId, subscriptionId: assigned.subscriptionId, approval });
    const approvalEvidence = await pool.query(
      "SELECT activation_approval_ref, activation_actor_user_id, activation_approved_by, activation_approved_at FROM saas_tenant_subscriptions WHERE id = $1",
      [assigned.subscriptionId]
    );
    expect(approvalEvidence.rows[0]).toMatchObject({
      activation_approval_ref: approval.reference,
      activation_actor_user_id: operatorId,
      activation_approved_by: ownerId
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
