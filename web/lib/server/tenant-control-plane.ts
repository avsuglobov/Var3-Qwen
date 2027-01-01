import { createHash, randomUUID } from "node:crypto";
import { getServerStore } from "@/lib/server/store";

type TenantStatus = "pending" | "active" | "suspended" | "closed";
type TenantRole = "tenant_admin" | "member";

interface Queryable {
  query(
    sql: string,
    values?: unknown[]
  ): Promise<{ rows: Record<string, unknown>[]; rowCount?: number | null }>;
}

interface TransactionalStore {
  transaction<T>(work: (client: Queryable) => Promise<T>): Promise<T>;
}

function controlPlaneStore(): TransactionalStore {
  const driver = getServerStore().driver;
  if (driver.name !== "postgres") {
    throw new Error("Tenant lifecycle requires the PostgreSQL control-plane store");
  }
  const candidate = driver as typeof driver & Partial<TransactionalStore>;
  if (typeof candidate.transaction !== "function") {
    throw new Error("Tenant lifecycle transaction capability is unavailable");
  }
  return candidate as TransactionalStore;
}

function requiredText(value: string, field: string): string {
  const normalized = value.trim();
  if (!normalized || normalized.length > 200) {
    throw new Error(`Invalid ${field}`);
  }
  return normalized;
}

/**
 * Service-boundary authorization: a caller-supplied actorUserId is only an identifier,
 * never proof of authority. Until Tenant Admin delegation has a complete authorization
 * contract, all control-plane mutations require an independently granted platform operator.
 * The row lock serializes this check with concurrent grant revocation in the same transaction.
 */
async function requirePlatformOperator(client: Queryable, actorUserId: string): Promise<void> {
  const grant = await client.query(
    `SELECT 1
       FROM saas_platform_operator_grants
      WHERE user_id = $1 AND status = 'active'
      FOR SHARE`,
    [actorUserId]
  );
  if (!grant.rows.length) {
    throw new Error("Active platform operator grant required");
  }
}

async function audit(
  client: Queryable,
  actorUserId: string,
  tenantId: string | null,
  workspaceId: string | null,
  action: string,
  targetType: string,
  targetId: string,
  metadata: Record<string, unknown> = {}
): Promise<void> {
  await client.query(
    `INSERT INTO saas_control_plane_audit
       (id, actor_user_id, tenant_id, workspace_id, action, target_type, target_id, outcome, metadata)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'success', $8::jsonb)`,
    [randomUUID(), actorUserId, tenantId, workspaceId, action, targetType, targetId, JSON.stringify(metadata)]
  );
}


function canonicalEventJson(value: unknown, ancestors = new Set<object>()): string {
  if (value === null) return "null";
  if (typeof value === "string" || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("Lifecycle event payload must be JSON serializable");
    return JSON.stringify(value);
  }
  if (typeof value !== "object") {
    throw new Error("Lifecycle event payload must be JSON serializable");
  }
  if (ancestors.has(value)) throw new Error("Lifecycle event payload must not contain cycles");
  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      return `[${value.map((item) => canonicalEventJson(item, ancestors)).join(",")}]`;
    }
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      throw new Error("Lifecycle event payload must contain only plain JSON objects");
    }
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map((key) => {
      const item = record[key];
      if (item === undefined) throw new Error("Lifecycle event payload must not contain undefined values");
      return `${JSON.stringify(key)}:${canonicalEventJson(item, ancestors)}`;
    }).join(",")}}`;
  } finally {
    ancestors.delete(value);
  }
}

/**
 * Consume one lifecycle event exactly once within this PostgreSQL transaction domain.
 *
 * Producers MUST supply the same stable eventId for every redelivery of the same
 * logical event. The inbox claim and handler effects share one transaction: a failed
 * handler rolls back the claim; concurrent redelivery waits on the unique key and
 * observes the committed receipt. Reusing an identity with different content fails
 * closed. External effects must be represented by an outbox row written by handler.
 */
async function consumeTenantLifecycleEventInTransaction(
  client: Queryable,
  input: {
    consumer: string;
    eventId: string;
    eventType: string;
    tenantId?: string | null;
    payload: unknown;
    handle: (client: Queryable) => Promise<void>;
  }
): Promise<{ processed: boolean; replayed: boolean }> {
  const consumer = requiredText(input.consumer, "consumer");
  const eventId = requiredText(input.eventId, "eventId");
  const eventType = requiredText(input.eventType, "eventType");
  const tenantId = input.tenantId == null ? null : requiredText(input.tenantId, "tenantId");
  const payloadHash = createHash("sha256").update(canonicalEventJson(input.payload)).digest("hex");

  const claimed = await client.query(
    `INSERT INTO saas_tenant_lifecycle_inbox
       (consumer_name, event_id, event_type, tenant_id, payload_sha256)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (consumer_name, event_id) DO NOTHING
     RETURNING event_id`,
    [consumer, eventId, eventType, tenantId, payloadHash]
  );
  if (!claimed.rows.length) {
    const existing = await client.query(
      `SELECT event_type, tenant_id, payload_sha256, processed_at
         FROM saas_tenant_lifecycle_inbox
        WHERE consumer_name = $1 AND event_id = $2
        FOR UPDATE`,
      [consumer, eventId]
    );
    const receipt = existing.rows[0];
    if (!receipt || receipt.event_type !== eventType ||
        (receipt.tenant_id == null ? null : String(receipt.tenant_id)) !== tenantId ||
        receipt.payload_sha256 !== payloadHash || !receipt.processed_at) {
      throw new Error("Lifecycle event identity was reused with different content or an invalid receipt");
    }
    return { processed: false, replayed: true };
  }

  await input.handle(client);
  const completed = await client.query(
    `UPDATE saas_tenant_lifecycle_inbox
        SET processed_at = now()
      WHERE consumer_name = $1 AND event_id = $2 AND processed_at IS NULL
      RETURNING event_id`,
    [consumer, eventId]
  );
  if (!completed.rows.length) throw new Error("Lifecycle event receipt could not be completed");
  return { processed: true, replayed: false };
}

/**
 * Consume an explicitly supplied lifecycle envelope. eventId must be the producer's
 * durable identity and MUST be reused unchanged on every delivery attempt.
 */
export async function consumeTenantLifecycleEvent(input: {
  consumer: string;
  eventId: string;
  eventType: string;
  tenantId?: string | null;
  payload: unknown;
  handle: (client: Queryable) => Promise<void>;
}): Promise<{ processed: boolean; replayed: boolean }> {
  return controlPlaneStore().transaction((client) =>
    consumeTenantLifecycleEventInTransaction(client, input)
  );
}

/**
 * Consume a lifecycle event produced by the control-plane audit log. The audit row's
 * primary key is the canonical eventId: it is committed atomically with the lifecycle
 * mutation and remains unchanged across CDC polling, worker retries and redelivery.
 * The source row, inbox receipt and consumer's database effects share one transaction.
 */
export async function consumeTenantLifecycleAuditEvent(input: {
  consumer: string;
  eventId: string;
  handle: (client: Queryable) => Promise<void>;
}): Promise<{ processed: boolean; replayed: boolean }> {
  const consumer = requiredText(input.consumer, "consumer");
  const eventId = requiredText(input.eventId, "eventId");
  return controlPlaneStore().transaction(async (client) => {
    const source = await client.query(
      `SELECT id, actor_user_id, tenant_id, workspace_id, action, target_type,
              target_id, outcome, metadata, occurred_at
         FROM saas_control_plane_audit
        WHERE id = $1
        FOR SHARE`,
      [eventId]
    );
    const row = source.rows[0];
    if (!row) throw new Error("Lifecycle audit event not found");
    const payload = {
      actorUserId: row.actor_user_id,
      workspaceId: row.workspace_id,
      targetType: row.target_type,
      targetId: row.target_id,
      outcome: row.outcome,
      metadata: row.metadata,
      occurredAt: row.occurred_at instanceof Date ? row.occurred_at.toISOString() : String(row.occurred_at)
    };
    return consumeTenantLifecycleEventInTransaction(client, {
      consumer,
      eventId: String(row.id),
      eventType: String(row.action),
      tenantId: row.tenant_id == null ? null : String(row.tenant_id),
      payload,
      handle: input.handle
    });
  });
}

/**
 * W-3.1 transactional control-plane primitives.
 *
 * These functions deliberately do not infer caller authority. HTTP entry points
 * must authenticate and authorize the actor before invoking them. Every successful
 * mutation and its audit record commit or roll back together.
 */
export async function createTenantWithAdmin(input: {
  actorUserId: string;
  name: string;
  adminUserId: string;
}): Promise<{ tenantId: string }> {
  const actorUserId = requiredText(input.actorUserId, "actorUserId");
  const name = requiredText(input.name, "name");
  const adminUserId = requiredText(input.adminUserId, "adminUserId");
  const tenantId = randomUUID();

  await controlPlaneStore().transaction(async (client) => {
    await requirePlatformOperator(client, actorUserId);
    await client.query(
      "INSERT INTO saas_tenants (id, name, status) VALUES ($1, $2, 'pending')",
      [tenantId, name]
    );
    await client.query(
      `INSERT INTO saas_tenant_memberships
         (tenant_id, user_id, role, status)
       VALUES ($1, $2, 'tenant_admin', 'active')`,
      [tenantId, adminUserId]
    );
    await audit(client, actorUserId, tenantId, null, "tenant.created", "tenant", tenantId, {
      initialAdminUserId: adminUserId
    });
  });

  return { tenantId };
}

export async function changeTenantStatus(input: {
  actorUserId: string;
  tenantId: string;
  status: TenantStatus;
}): Promise<void> {
  const actorUserId = requiredText(input.actorUserId, "actorUserId");
  const tenantId = requiredText(input.tenantId, "tenantId");
  const status = input.status;
  if (!["pending", "active", "suspended", "closed"].includes(status)) {
    throw new Error("Invalid Tenant status");
  }

  await controlPlaneStore().transaction(async (client) => {
    await requirePlatformOperator(client, actorUserId);
    const current = await client.query(
      "SELECT status, generation_epoch FROM saas_tenants WHERE id = $1 FOR UPDATE",
      [tenantId]
    );
    if (!current.rows.length || current.rows[0].status === "closed") {
      throw new Error("Tenant not found or already closed");
    }
    const currentStatus = String(current.rows[0].status) as TenantStatus;
    if (currentStatus === status) return;

    const allowed =
      (currentStatus === "pending" && ["active", "suspended", "closed"].includes(status)) ||
      (currentStatus === "active" && ["suspended", "closed"].includes(status)) ||
      (currentStatus === "suspended" && ["active", "closed"].includes(status));
    if (!allowed) {
      throw new Error(`Invalid Tenant lifecycle transition: ${currentStatus} -> ${status}`);
    }

    if (status === "active") {
      const admins = await client.query(
        "SELECT user_id FROM saas_tenant_memberships WHERE tenant_id = $1 AND role = 'tenant_admin' AND status = 'active' FOR UPDATE",
        [tenantId]
      );
      if (!admins.rows.length) {
        throw new Error("Tenant must retain at least one active Tenant Admin before activation");
      }
    }

    const updated = await client.query(
      `UPDATE saas_tenants
          SET status = $2,
              generation_epoch = generation_epoch + 1,
              updated_at = now(),
              closed_at = CASE WHEN $2 = 'closed' THEN COALESCE(closed_at, now()) ELSE NULL END
        WHERE id = $1 AND status = $3
        RETURNING id, generation_epoch`,
      [tenantId, status, currentStatus]
    );
    if (!updated.rows.length) throw new Error("Tenant lifecycle state changed; retry after review");

    if (status === "active") {
      await client.query(
        `UPDATE saas_tenant_memberships
            SET scope_generation_epoch = $2,
                version = version + 1,
                updated_at = now()
          WHERE tenant_id = $1 AND status = 'active'`,
        [tenantId, String(updated.rows[0].generation_epoch)]
      );
    }

    await client.query(
      `UPDATE saas_tenant_workspaces
          SET mapping_state = 'pending_review',
              approved_at = NULL,
              approved_by = NULL
        WHERE tenant_id = $1
          AND mapping_state = 'approved'
          AND scope_generation_epoch <> $2`,
      [tenantId, String(updated.rows[0].generation_epoch)]
    );
    await audit(client, actorUserId, tenantId, null, `tenant.status.${status}`, "tenant", tenantId, {
      previousGenerationEpoch: String(current.rows[0].generation_epoch),
      generationEpoch: String(updated.rows[0].generation_epoch)
    });
  });
}
export async function registerWorkspaceMapping(input: {
  actorUserId: string;
  tenantId: string;
  workspaceId: string;
}): Promise<void> {
  const actorUserId = requiredText(input.actorUserId, "actorUserId");
  const tenantId = requiredText(input.tenantId, "tenantId");
  const workspaceId = requiredText(input.workspaceId, "workspaceId");
  if (workspaceId === "default") throw new Error("The compatibility default Workspace cannot be mapped as a customer Workspace");

  await controlPlaneStore().transaction(async (client) => {
    await requirePlatformOperator(client, actorUserId);
    const existing = await client.query(
      "SELECT tenant_id FROM saas_tenant_workspaces WHERE workspace_id = $1 FOR UPDATE",
      [workspaceId]
    );
    if (existing.rows.length) {
      const currentTenantId = String(existing.rows[0].tenant_id);
      throw new Error(
        currentTenantId === tenantId
          ? "Workspace already has a Tenant mapping; use the explicit mapping review workflow"
          : "Workspace is already assigned to another Tenant; explicit remapping review is required"
      );
    }
    await client.query(
      `INSERT INTO saas_tenant_workspaces
         (workspace_id, tenant_id, mapping_state, approved_at, approved_by)
       VALUES ($1, $2, 'pending_review', NULL, NULL)`,
      [workspaceId, tenantId]
    );
    await audit(client, actorUserId, tenantId, workspaceId, "workspace.mapping.pending_review", "workspace", workspaceId);
  });
}

/** Approval requires a separately approved owner mapping artifact and must never be auto-called. */
export async function approveWorkspaceMapping(input: {
  actorUserId: string;
  tenantId: string;
  workspaceId: string;
  approvalReference: string;
}): Promise<void> {
  const actorUserId = requiredText(input.actorUserId, "actorUserId");
  const tenantId = requiredText(input.tenantId, "tenantId");
  const workspaceId = requiredText(input.workspaceId, "workspaceId");
  const approvalReference = requiredText(input.approvalReference, "approvalReference");

  await controlPlaneStore().transaction(async (client) => {
    await requirePlatformOperator(client, actorUserId);
    const updated = await client.query(
      `UPDATE saas_tenant_workspaces tw
          SET mapping_state = 'approved',
              approved_at = now(),
              approved_by = $3,
              scope_generation_epoch = t.generation_epoch
         FROM saas_tenants t
        WHERE tw.workspace_id = $1
          AND tw.tenant_id = $2
          AND tw.mapping_state = 'pending_review'
          AND t.id = tw.tenant_id
          AND t.status = 'active'
        RETURNING tw.workspace_id`,
      [workspaceId, tenantId, actorUserId]
    );
    if (!updated.rows.length) throw new Error("Pending Workspace mapping not found");
    await audit(client, actorUserId, tenantId, workspaceId, "workspace.mapping.approved", "workspace", workspaceId, {
      approvalReference
    });
  });
}

export async function setTenantMembership(input: {
  actorUserId: string;
  tenantId: string;
  userId: string;
  role: TenantRole;
  status: "active" | "suspended" | "revoked";
}): Promise<void> {
  const actorUserId = requiredText(input.actorUserId, "actorUserId");
  const tenantId = requiredText(input.tenantId, "tenantId");
  const userId = requiredText(input.userId, "userId");
  if (!["tenant_admin", "member"].includes(input.role)) throw new Error("Invalid Tenant role");
  if (!["active", "suspended", "revoked"].includes(input.status)) throw new Error("Invalid membership status");

  await controlPlaneStore().transaction(async (client) => {
    await requirePlatformOperator(client, actorUserId);
    const tenant = await client.query(
      "SELECT id, status, generation_epoch FROM saas_tenants WHERE id = $1 FOR UPDATE",
      [tenantId]
    );
    if (!tenant.rows.length || tenant.rows[0].status === "closed") {
      throw new Error("Tenant not found or closed");
    }

    const current = await client.query(
      "SELECT role, status, scope_generation_epoch FROM saas_tenant_memberships WHERE tenant_id = $1 AND user_id = $2 FOR UPDATE",
      [tenantId, userId]
    );
    const currentRow = current.rows[0];
    if (
      currentRow?.role === input.role &&
      currentRow?.status === input.status &&
      String(currentRow?.scope_generation_epoch) === String(tenant.rows[0].generation_epoch)
    ) {
      return; // Safe replay: do not advance version or duplicate the audit event.
    }
    const isRemovingLastAdmin =
      currentRow?.role === "tenant_admin" &&
      currentRow?.status === "active" &&
      (input.role !== "tenant_admin" || input.status !== "active");
    if (isRemovingLastAdmin) {
      const admins = await client.query(
        "SELECT count(*)::int AS count FROM saas_tenant_memberships WHERE tenant_id = $1 AND role = 'tenant_admin' AND status = 'active'",
        [tenantId]
      );
      if (Number(admins.rows[0]?.count ?? 0) <= 1) {
        throw new Error("Cannot remove or demote the last active Tenant Admin");
      }
    }

    const result = await client.query(
      `INSERT INTO saas_tenant_memberships
         (tenant_id, user_id, role, status, version, scope_generation_epoch, revoked_at)
       VALUES ($1, $2, $3, $4, 1,
               (SELECT generation_epoch FROM saas_tenants WHERE id = $1),
               CASE WHEN $4 = 'revoked' THEN now() ELSE NULL END)
       ON CONFLICT (tenant_id, user_id) DO UPDATE
         SET role = EXCLUDED.role,
             status = EXCLUDED.status,
             scope_generation_epoch = EXCLUDED.scope_generation_epoch,
             version = saas_tenant_memberships.version + 1,
             updated_at = now(),
             revoked_at = CASE WHEN EXCLUDED.status = 'revoked' THEN now() ELSE NULL END
       RETURNING version`,
      [tenantId, userId, input.role, input.status]
    );
    await audit(client, actorUserId, tenantId, null, `tenant.membership.${input.status}`, "user", userId, {
      role: input.role,
      version: result.rows[0]?.version ?? null
    });
  });
}


/**
 * Atomic self-service Workspace provisioning for an already active Tenant.
 *
 * Unlike legacy Workspace creation, this binds ownership, the initial Workspace
 * Admin membership, the approved mapping and the audit record in one PostgreSQL
 * transaction. Authority is rechecked under row lock; a workspace-admin role in
 * some other Tenant is not sufficient.
 */
export async function provisionTenantWorkspace(input: {
  actorUserId: string;
  tenantId: string;
  name: string;
  onboardingRunId?: string;
}): Promise<{ workspaceId: string; slug: string }> {
  const actorUserId = requiredText(input.actorUserId, "actorUserId");
  const tenantId = requiredText(input.tenantId, "tenantId");
  const name = requiredText(input.name, "name");
  if (name.length > 100) throw new Error("Invalid Workspace name");

  const workspaceId = randomUUID();
  const slug = `ws-${workspaceId.slice(0, 8)}`;

  await controlPlaneStore().transaction(async (client) => {
    const authority = await client.query(
      `SELECT t.id, t.generation_epoch
         FROM saas_tenants t
         INNER JOIN saas_tenant_memberships tm
           ON tm.tenant_id = t.id
          AND tm.user_id = $2
          AND tm.role = 'tenant_admin'
          AND tm.status = 'active'
          AND tm.scope_generation_epoch = t.generation_epoch
        WHERE t.id = $1
          AND t.status = 'active'
        FOR UPDATE OF t, tm`,
      [tenantId, actorUserId]
    );
    if (!authority.rows.length) {
      throw new Error("Active Tenant Admin membership required for Workspace provisioning");
    }
    if (input.onboardingRunId) {
      const run = await client.query(
        "SELECT status FROM saas_onboarding_runs WHERE tenant_id=$1 AND id=$2 FOR UPDATE",
        [tenantId, input.onboardingRunId]
      );
      if (!run.rows.length || run.rows[0].status !== "provisioning") {
        throw new Error("Onboarding run must be in provisioning state");
      }
    }

    await client.query(
      "INSERT INTO workspaces (id, name, slug, plan) VALUES ($1, $2, $3, 'free')",
      [workspaceId, name, slug]
    );
    await client.query(
      "INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'admin')",
      [workspaceId, actorUserId]
    );
    await client.query(
      `INSERT INTO saas_tenant_workspaces
         (workspace_id, tenant_id, mapping_state, approved_at, approved_by, scope_generation_epoch)
       VALUES ($1, $2, 'approved', now(), $3, $4)`,
      [workspaceId, tenantId, actorUserId, String(authority.rows[0].generation_epoch)]
    );
    if (input.onboardingRunId) {
      await client.query(
        "UPDATE saas_onboarding_runs SET status='active',configuration=configuration || jsonb_build_object('workspaceId',$3::text),started_at=COALESCE(started_at,now()),completed_at=now(),failure_code=NULL WHERE tenant_id=$1 AND id=$2",
        [tenantId, input.onboardingRunId, workspaceId]
      );
    }
    await audit(
      client,
      actorUserId,
      tenantId,
      workspaceId,
      "workspace.provisioned",
      "workspace",
      workspaceId,
      { name, slug, provisioning: "tenant_admin_self_service", onboardingRunId: input.onboardingRunId ?? null }
    );
  });

  return { workspaceId, slug };
}
