import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client, Pool } from "pg";
import { migratePostgres } from "@/lib/server/storage/pg-migrations";
import { assertPgSafeHarness } from "@/lib/server/storage/pg-safe-harness";

const adminUrl = process.env.TXCORE_TEST_MIGRATION_URL;
if (process.env.AIWS_PG_LIVE_REQUIRED === "1" && !adminUrl) {
  throw new Error("AIWS_PG_LIVE_REQUIRED=1, but TXCORE_TEST_MIGRATION_URL is missing");
}
describe.skipIf(!adminUrl)("W-4.11..W-4.17 PostgreSQL foundation", () => {
  let pool: Pool;
  beforeAll(async () => { pool = new Pool({ connectionString: adminUrl, max: 4 }); await assertPgSafeHarness(pool, adminUrl!, "saas-foundation", "migrator"); await migratePostgres(pool); });
  afterAll(async () => { if (pool) await pool.end(); });
  it("creates SaaS foundations for blocks 11–14 without publishing commercial values", async () => {
    const result = await pool.query(`
      SELECT
        to_regclass('saas_tenant_integrations') IS NOT NULL AS integrations,
        to_regclass('saas_ai_credit_lots') IS NOT NULL AS lots,
        to_regclass('saas_ai_credit_ledger') IS NOT NULL AS ledger,
        to_regclass('saas_ai_usage_reservations') IS NOT NULL AS reservations,
        to_regclass('saas_ai_user_limits') IS NOT NULL AS user_limits,
        to_regclass('saas_ai_provider_usage') IS NOT NULL AS provider_usage,
        (SELECT count(*) = 3 FROM information_schema.columns WHERE table_name = 'saas_ai_provider_usage' AND column_name IN ('usage_unit','usage_amount','outcome')) AS provider_usage_dimensions,
        to_regclass('saas_permissions') IS NOT NULL AS permissions,
        to_regclass('saas_tenant_roles') IS NOT NULL AS roles,
        to_regclass('saas_tenant_role_permissions') IS NOT NULL AS role_permissions,
        to_regclass('saas_tenant_role_assignments') IS NOT NULL AS assignments,
        to_regclass('saas_tenant_teams') IS NOT NULL AS teams,
        to_regclass('saas_tenant_team_memberships') IS NOT NULL AS team_memberships,
        to_regclass('saas_assistants') IS NOT NULL AS assistants,
        to_regclass('saas_assistant_versions') IS NOT NULL AS assistant_versions,
        to_regclass('saas_knowledge_sources') IS NOT NULL AS knowledge_sources,
        to_regclass('saas_knowledge_documents') IS NOT NULL AS knowledge_documents,
        to_regclass('saas_support_tickets') IS NOT NULL AS tickets,
        to_regclass('saas_support_ticket_events') IS NOT NULL AS ticket_events,
        to_regclass('saas_support_sla_policies') IS NOT NULL AS sla_policies,
        to_regclass('saas_support_incidents') IS NOT NULL AS incidents,
        to_regclass('saas_onboarding_runs') IS NOT NULL AS onboarding_runs,
        to_regclass('saas_import_jobs') IS NOT NULL AS import_jobs,
        to_regclass('saas_import_job_rows') IS NOT NULL AS import_job_rows,
        to_regclass('saas_onboarding_templates') IS NOT NULL AS onboarding_templates,
        to_regclass('saas_legal_document_versions') IS NOT NULL AS legal_documents,
        to_regclass('saas_tenant_legal_acceptances') IS NOT NULL AS legal_acceptances,
        to_regclass('saas_payment_attempts') IS NOT NULL AS payment_attempts,
        to_regclass('saas_payment_retry_state') IS NOT NULL AS payment_retry_state,
        to_regclass('saas_refund_requests') IS NOT NULL AS refunds,
        to_regclass('saas_subscription_cancellations') IS NOT NULL AS cancellations,
        to_regclass('saas_commercial_terms_versions') IS NOT NULL AS commercial_terms,
        to_regclass('saas_support_status_components') IS NOT NULL AS status_components,
        to_regclass('saas_support_incident_updates') IS NOT NULL AS incident_updates,
        to_regclass('saas_support_notification_subscriptions') IS NOT NULL AS notification_subscriptions,
        to_regclass('saas_tenant_commercial_terms_acceptances') IS NOT NULL AS terms_acceptances,
        to_regclass('saas_commercial_invoices') IS NOT NULL AS commercial_invoices,
        to_regclass('saas_commercial_receipts') IS NOT NULL AS commercial_receipts,
        to_regclass('saas_commercial_document_deliveries') IS NOT NULL AS document_deliveries
    `);
    expect(Object.values(result.rows[0])).toEqual(Array(39).fill(true));
    const seeds = await pool.query("SELECT count(*)::int AS n FROM saas_tenant_roles");
    expect(seeds.rows[0].n).toBe(0);
    const planSeeds = await pool.query("SELECT count(*)::int AS n FROM saas_plan_catalog");
    expect(planSeeds.rows[0].n).toBe(0);
  });
  it("stores row-level import outcomes with tenant/job/row identity and recovery metadata", async () => {
    const columns = await pool.query(
      "SELECT column_name FROM information_schema.columns WHERE table_name='saas_import_job_rows'"
    );
    const names = new Set(columns.rows.map(row => String(row.column_name)));
    for (const required of [
      "tenant_id","import_job_id","row_number","source_row_digest","status",
      "lead_id","error_code","attempt_count","first_started_at",
      "last_attempt_at","completed_at","created_at","updated_at"
    ]) expect(names.has(required)).toBe(true);
    const constraints = await pool.query(
      "SELECT count(*)::int AS n FROM pg_constraint WHERE conrelid='saas_import_job_rows'::regclass AND contype='c'"
    );
    expect(constraints.rows[0].n).toBeGreaterThanOrEqual(5);
  });

  it("persists anonymous public Widget provider usage with Tenant attribution and idempotent replay", async () => {
    const client = await pool.connect();
    const tenantId = "9f1f8e71-7f6a-4f4c-9a7d-000000000001";
    try {
      await client.query("BEGIN");
      await client.query(
        "INSERT INTO saas_tenants (id, name, status) VALUES ($1, 'Anonymous Widget Usage Fixture', 'active') ON CONFLICT DO NOTHING",
        [tenantId]
      );
      const insert = (id: string) => client.query(
        `INSERT INTO saas_ai_provider_usage
         (id, tenant_id, actor_type, user_id, operation_id, category, provider, model,
          prompt_tokens, completion_tokens, total_tokens, usage_unit, usage_amount, outcome, idempotency_key, metadata)
         VALUES ($1,$2,'public_widget_anonymous',NULL,'widget-operation-1','llm','fixture',NULL,
          2,3,5,'tokens',5,'confirmed','widget-idempotency-fixture-1','{"actorType":"public_widget_anonymous"}'::jsonb)
         ON CONFLICT (tenant_id, idempotency_key) DO NOTHING`,
        [id, tenantId]
      );
      const first = await insert("9f1f8e71-7f6a-4f4c-9a7d-000000000011");
      const replay = await insert("9f1f8e71-7f6a-4f4c-9a7d-000000000012");
      expect(first.rowCount).toBe(1);
      expect(replay.rowCount).toBe(0);
      const stored = await client.query(
        "SELECT actor_type, user_id, tenant_id, total_tokens FROM saas_ai_provider_usage WHERE tenant_id=$1 AND idempotency_key='widget-idempotency-fixture-1'",
        [tenantId]
      );
      expect(stored.rows).toEqual([{
        actor_type: "public_widget_anonymous", user_id: null, tenant_id: tenantId, total_tokens: "5"
      }]);
      await expect(client.query(
        `INSERT INTO saas_ai_provider_usage
         (id,tenant_id,actor_type,user_id,operation_id,category,provider,prompt_tokens,completion_tokens,total_tokens,idempotency_key)
         VALUES ($1,$2,'member',NULL,'invalid-member-operation','llm','fixture',0,0,0,'invalid-member-actor')`,
        ["9f1f8e71-7f6a-4f4c-9a7d-000000000013", tenantId]
      )).rejects.toMatchObject({ code: "23514" });
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  });

  it("rejects AI ledger mutation and retains immutable credit lots", async () => {
    const tenantId = "d1f6b2b7-3e6c-4c8f-8b2e-6a6d6c6d6c6d";
    await pool.query("INSERT INTO saas_tenants (id, name, status) VALUES ($1, 'AI foundation fixture', 'active') ON CONFLICT DO NOTHING", [tenantId]);
    await pool.query("INSERT INTO saas_tenant_memberships (tenant_id, user_id, role, status) VALUES ($1, 'w4-ai-fixture-user', 'tenant_admin', 'active') ON CONFLICT DO NOTHING", [tenantId]);
    const lotId = "d1f6b2b7-3e6c-4c8f-8b2e-6a6d6c6d6c6e";
    await pool.query("INSERT INTO saas_ai_credit_lots (id, tenant_id, lot_kind, issued_credits, expires_at, source_ref, created_by) VALUES ($1,$2,'plan_period',10,now()+interval '1 day','synthetic-lot','test')", [lotId, tenantId]);
    await expect(pool.query("UPDATE saas_ai_credit_lots SET issued_credits=20 WHERE id=$1", [lotId])).rejects.toMatchObject({ code: "55000" });
    await pool.query("INSERT INTO saas_ai_credit_ledger (id,tenant_id,lot_id,operation_id,entry_type,delta_credits,idempotency_key) VALUES ($1,$2,$3,'grant-fixture','grant',10,'grant-fixture')", ["d1f6b2b7-3e6c-4c8f-8b2e-6a6d6c6d6c6f",tenantId,lotId]);
    await expect(pool.query("UPDATE saas_ai_credit_ledger SET delta_credits=5 WHERE id=$1", ["d1f6b2b7-3e6c-4c8f-8b2e-6a6d6c6d6c6f"])).rejects.toMatchObject({ code: "55000" });
  });
  it("persists tenant provider usage once and rejects mutation", async () => {
    const tenantId = "d1f6b2b7-3e6c-4c8f-8b2e-6a6d6c6d6c70";
    await pool.query("INSERT INTO saas_tenants (id, name, status) VALUES ($1, 'AI usage fixture', 'active') ON CONFLICT DO NOTHING", [tenantId]);
    await pool.query("INSERT INTO saas_tenant_memberships (tenant_id, user_id, role, status) VALUES ($1, 'w4-ai-usage-user', 'tenant_admin', 'active') ON CONFLICT DO NOTHING", [tenantId]);
    const id = "d1f6b2b7-3e6c-4c8f-8b2e-6a6d6c6d6c71";
    const insert = `INSERT INTO saas_ai_provider_usage
      (id,tenant_id,user_id,operation_id,category,provider,model,prompt_tokens,completion_tokens,total_tokens,usage_unit,usage_amount,outcome,idempotency_key)
      VALUES ($1,$2,'w4-ai-usage-user','op-w4-16','stt','fixture-provider',NULL,0,0,0,'characters',37,'confirmed','op-w4-16')
      ON CONFLICT (tenant_id,idempotency_key) DO NOTHING`;
    await pool.query(insert, [id, tenantId]);
    await pool.query(insert, [id, tenantId]);
    const saved = await pool.query("SELECT id, usage_unit, usage_amount, outcome FROM saas_ai_provider_usage WHERE tenant_id=$1 AND idempotency_key='op-w4-16'", [tenantId]);
    expect(saved.rows).toHaveLength(1);
    expect(saved.rows[0]).toMatchObject({ usage_unit: "characters", usage_amount: "37", outcome: "confirmed" });
    await expect(pool.query("UPDATE saas_ai_provider_usage SET usage_amount=38 WHERE id=$1", [id])).rejects.toMatchObject({ code: "55000" });
  });

  it("accepts configurable SLA and legal metadata but rejects invalid commercial states", async () => {
    const tenantId = "e1f6b2b7-3e6c-4c8f-8b2e-6a6d6c6d6c6d";
    await pool.query("INSERT INTO saas_tenants (id,name,status) VALUES ($1,'Product blocks fixture','active') ON CONFLICT DO NOTHING",[tenantId]);
    const tenantDefaults = await pool.query("SELECT data_region,lifecycle_state,tenant_kind FROM saas_tenants WHERE id=$1",[tenantId]);
    expect(tenantDefaults.rows[0]).toEqual({data_region:'ru-central',lifecycle_state:'active',tenant_kind:'production'});
    await pool.query("INSERT INTO saas_support_sla_policies (id,tenant_id,plan_code,first_response_minutes,resolution_minutes) VALUES ($1,$2,'starter',NULL,NULL)",["e1f6b2b7-3e6c-4c8f-8b2e-6a6d6c6d6c6e",tenantId]);
    await expect(pool.query("INSERT INTO saas_support_sla_policies (id,tenant_id,plan_code,first_response_minutes) VALUES ($1,$2,'starter',0)",["e1f6b2b7-3e6c-4c8f-8b2e-6a6d6c6d6c6f",tenantId])).rejects.toMatchObject({code:"23514"});
    await expect(pool.query("INSERT INTO saas_legal_document_versions (id,kind,version,content_sha256,storage_ref,effective_at) VALUES ($1,'offer',1,'bad','legal/ref',now())",["e1f6b2b7-3e6c-4c8f-8b2e-6a6d6c6d6c70"])).rejects.toMatchObject({code:"23514"});
    await pool.query("INSERT INTO saas_support_tickets (id,tenant_id,subject,description,status,priority) VALUES ($1,$2,'Help','Request','open','normal')",["e1f6b2b7-3e6c-4c8f-8b2e-6a6d6c6d6c71",tenantId]);
    const userId = "w4-product-block-owner";
    await pool.query("INSERT INTO saas_tenant_memberships (tenant_id,user_id,role,status) VALUES ($1,$2,'tenant_admin','active') ON CONFLICT DO NOTHING",[tenantId,userId]);
    const assistantId = "e1f6b2b7-3e6c-4c8f-8b2e-6a6d6c6d6c72";
    await pool.query("INSERT INTO saas_assistants (id,tenant_id,owner_user_id,code,display_name,status,current_version) VALUES ($1,$2,$3,'sales','Sales','draft',1)",[assistantId,tenantId,userId]);
    await pool.query("INSERT INTO saas_assistant_versions (tenant_id,assistant_id,version,model_mode,created_by) VALUES ($1,$2,1,'auto',$3)",[tenantId,assistantId,userId]);
    await expect(pool.query("UPDATE saas_assistant_versions SET task_rules='[]'::jsonb WHERE tenant_id=$1 AND assistant_id=$2",[tenantId,assistantId])).rejects.toMatchObject({code:"55000"});
    const legalId = "e1f6b2b7-3e6c-4c8f-8b2e-6a6d6c6d6c73";
    await pool.query("INSERT INTO saas_legal_document_versions (id,kind,version,content_sha256,storage_ref,effective_at) VALUES ($1,'offer',1,$2,'legal/offer-v1',now())",[legalId,"a".repeat(64)]);
    await pool.query("UPDATE saas_legal_document_versions SET published_at=now(),published_by='owner' WHERE id=$1",[legalId]);
    await expect(pool.query("UPDATE saas_legal_document_versions SET content_sha256=$2 WHERE id=$1",[legalId,"b".repeat(64)])).rejects.toMatchObject({code:"55000"});
    const invoiceId = "e1f6b2b7-3e6c-4c8f-8b2e-6a6d6c6d6c74";
    await expect(pool.query("INSERT INTO saas_commercial_invoices (id,tenant_id,invoice_number,customer_type,amount_minor,currency,purpose,status,idempotency_key) VALUES ($1,$2,'INV-INVALID','company',100,'RUB','Service','issued','inv-invalid')",[invoiceId,tenantId])).rejects.toMatchObject({code:"23514"});
    await pool.query("INSERT INTO saas_commercial_invoices (id,tenant_id,invoice_number,customer_type,customer_reference,amount_minor,currency,purpose,status,idempotency_key) VALUES ($1,$2,'INV-1','company','company-ref',100,'RUB','SaaS service','issued','inv-1')",[invoiceId,tenantId]);
    await pool.query("INSERT INTO saas_commercial_receipts (id,tenant_id,invoice_id,fiscalization_provider,status) VALUES ($1,$2,$3,'unconfigured','pending')",["e1f6b2b7-3e6c-4c8f-8b2e-6a6d6c6d6c75",tenantId,invoiceId]);
    await expect(pool.query("INSERT INTO saas_tenants (id,name,status,tenant_kind) VALUES ($1,'Invalid demo','active','demo')",["e1f6b2b7-3e6c-4c8f-8b2e-6a6d6c6d6c76"])).rejects.toMatchObject({code:"23514"});


  });

  it("uses session advisory locks to exclude concurrent import executors and releases ownership after backend termination", async () => {
    // Use a dedicated Client rather than a pooled client: pg_terminate_backend
    // intentionally causes SQLSTATE 57P01 on the client socket. A Pool client
    // would surface that asynchronous socket error through the shared pool.
    const first = new Client({ connectionString: adminUrl });
    const second = await pool.connect();
    const lockKey = "saas-import:synthetic-tenant:synthetic-job";
    let firstEnded = false;
    try {
      await first.connect();
      const backendError = new Promise<Error>((resolve) => {
        first.once("error", resolve);
      });
      const acquired = await first.query("SELECT pg_try_advisory_lock(hashtextextended($1, 0)) AS acquired", [lockKey]);
      expect(acquired.rows[0].acquired).toBe(true);
      const competing = await second.query("SELECT pg_try_advisory_lock(hashtextextended($1, 0)) AS acquired", [lockKey]);
      expect(competing.rows[0].acquired).toBe(false);
      const backend = await first.query("SELECT pg_backend_pid() AS pid");
      const terminated = await second.query("SELECT pg_terminate_backend($1) AS terminated", [backend.rows[0].pid]);
      expect(terminated.rows[0].terminated).toBe(true);

      const socketError = await backendError;
      expect(socketError).toMatchObject({ code: "57P01" });
      await first.end().catch(() => undefined);
      firstEnded = true;

      const retried = await second.query("SELECT pg_try_advisory_lock(hashtextextended($1, 0)) AS acquired", [lockKey]);
      expect(retried.rows[0].acquired).toBe(true);
      await second.query("SELECT pg_advisory_unlock(hashtextextended($1, 0))", [lockKey]);
    } finally {
      if (!firstEnded) await first.end().catch(() => undefined);
      second.release();
    }
  });


  it("isolates assistant versions and knowledge sources by Tenant in real PostgreSQL", async () => {
    const tenantA = "a41f6b2b-3e6c-4c8f-8b2e-6a6d6c6d6c01";
    const tenantB = "a41f6b2b-3e6c-4c8f-8b2e-6a6d6c6d6c02";
    const assistantId = "a41f6b2b-3e6c-4c8f-8b2e-6a6d6c6d6c03";
    const sourceId = "a41f6b2b-3e6c-4c8f-8b2e-6a6d6c6d6c04";
    const ownerA = "w4-ai-security-owner-a";
    const ownerB = "w4-ai-security-owner-b";

    await pool.query(
      "INSERT INTO saas_tenants (id,name,status) VALUES ($1,'AI security Tenant A','active'),($2,'AI security Tenant B','active') ON CONFLICT DO NOTHING",
      [tenantA,tenantB]
    );
    await pool.query(
      "INSERT INTO saas_tenant_memberships (tenant_id,user_id,role,status) VALUES ($1,$2,'tenant_admin','active'),($3,$4,'tenant_admin','active') ON CONFLICT DO NOTHING",
      [tenantA,ownerA,tenantB,ownerB]
    );
    await pool.query(
      "INSERT INTO saas_assistants (id,tenant_id,owner_user_id,code,display_name,status,current_version) VALUES ($1,$2,$3,'security_a','Tenant A assistant','active',1)",
      [assistantId,tenantA,ownerA]
    );
    await pool.query(
      "INSERT INTO saas_assistant_versions (tenant_id,assistant_id,version,model_mode,task_rules,knowledge_source_ids,created_by) VALUES ($1,$2,1,'auto','[]'::jsonb,$3::jsonb,$4)",
      [tenantA,assistantId,JSON.stringify([sourceId]),ownerA]
    );
    await pool.query(
      "INSERT INTO saas_knowledge_sources (id,tenant_id,source_kind,source_ref,display_name,status,allowed_user_ids,allowed_assistant_ids,created_by) VALUES ($1,$2,'document','security-fixture','Tenant A source','active',$3::jsonb,$4::jsonb,$5)",
      [sourceId,tenantA,JSON.stringify([ownerA]),JSON.stringify([assistantId]),ownerA]
    );

    const tenantARead = await pool.query(
      "SELECT a.id,a.status,v.system_instruction,v.task_rules,v.knowledge_source_ids FROM saas_assistants a INNER JOIN saas_assistant_versions v ON v.tenant_id=a.tenant_id AND v.assistant_id=a.id AND v.version=a.current_version WHERE a.tenant_id=$1 AND a.id=$2",
      [tenantA,assistantId]
    );
    const tenantBRead = await pool.query(
      "SELECT a.id,a.status,v.system_instruction FROM saas_assistants a INNER JOIN saas_assistant_versions v ON v.tenant_id=a.tenant_id AND v.assistant_id=a.id AND v.version=a.current_version WHERE a.tenant_id=$1 AND a.id=$2",
      [tenantB,assistantId]
    );
    expect(tenantARead.rows).toHaveLength(1);
    expect(tenantARead.rows[0]).toMatchObject({ id:assistantId,status:"active",knowledge_source_ids:[sourceId] });
    expect(tenantBRead.rows).toHaveLength(0);

    await expect(pool.query(
      "INSERT INTO saas_assistant_versions (tenant_id,assistant_id,version,model_mode,created_by) VALUES ($1,$2,1,'auto',$3)",
      [tenantB,assistantId,ownerB]
    )).rejects.toMatchObject({ code:"23503" });

    const sourceARead = await pool.query(
      "SELECT id,tenant_id,status,allowed_user_ids,allowed_assistant_ids FROM saas_knowledge_sources WHERE tenant_id=$1 AND id=ANY($2::uuid[])",
      [tenantA,[sourceId]]
    );
    const sourceBRead = await pool.query(
      "SELECT id,tenant_id,status FROM saas_knowledge_sources WHERE tenant_id=$1 AND id=ANY($2::uuid[])",
      [tenantB,[sourceId]]
    );
    expect(sourceARead.rows).toHaveLength(1);
    expect(sourceARead.rows[0]).toMatchObject({
      tenant_id:tenantA,status:"active",
      allowed_user_ids:[ownerA],allowed_assistant_ids:[assistantId]
    });
    expect(sourceBRead.rows).toHaveLength(0);

    await expect(pool.query(
      "INSERT INTO saas_knowledge_documents (tenant_id,source_id,document_key,content_sha256,storage_ref,version,status) VALUES ($1,$2,'cross-tenant.txt',$3,'blob://synthetic',1,'indexed')",
      [tenantB,sourceId,"a".repeat(64)]
    )).rejects.toMatchObject({ code:"23503" });
  });


  it("serializes AI knowledge-source revocation against an in-flight authorized read", async () => {
    const tenantId = "b51f6b2b-3e6c-4c8f-8b2e-6a6d6c6d6c11";
    const sourceId = "b51f6b2b-3e6c-4c8f-8b2e-6a6d6c6d6c12";
    const assistantId = "b51f6b2b-3e6c-4c8f-8b2e-6a6d6c6d6c13";
    const workspaceId = "w4-ai-lock-workspace";
    await pool.query("INSERT INTO saas_tenants (id,name,status) VALUES ($1,'AI lock Tenant','active')",[tenantId]);
    await pool.query("INSERT INTO workspaces (id,name,slug,plan) VALUES ($1,'AI lock workspace',$1,'free')",[workspaceId]);
    await pool.query("INSERT INTO saas_tenant_workspaces (workspace_id,tenant_id,mapping_state,approved_at,approved_by) VALUES ($1,$2,'approved',now(),'fixture')",[workspaceId,tenantId]);
    await pool.query("INSERT INTO saas_tenant_memberships (tenant_id,user_id,role,status) VALUES ($1,'lock-owner','tenant_admin','active')",[tenantId]);
    await pool.query("INSERT INTO saas_assistants (id,tenant_id,owner_user_id,code,display_name,status,current_version) VALUES ($1,$2,'lock-owner','lock_assistant','Lock assistant','active',1)",[assistantId,tenantId]);
    await pool.query("INSERT INTO saas_assistant_versions (tenant_id,assistant_id,version,model_mode,created_by) VALUES ($1,$2,1,'auto','lock-owner')",[tenantId,assistantId]);
    await pool.query("INSERT INTO saas_knowledge_sources (id,tenant_id,source_kind,source_ref,display_name,status,created_by) VALUES ($1,$2,'document','lock-fixture','Lock source','active','lock-owner')",[sourceId,tenantId]);
    await pool.query("INSERT INTO saas_knowledge_documents (tenant_id,source_id,document_key,content_sha256,storage_ref,version,status,workspace_id) VALUES ($1,$2,'lock.txt',$3,'blob://lock-fixture',1,'indexed',$4)",[tenantId,sourceId,"b".repeat(64),workspaceId]);

    const reader = await pool.connect();
    const writer = await pool.connect();
    let readerOpen = false;
    let updatePromise: Promise<unknown> | null = null;
    try {
      await reader.query("BEGIN");
      readerOpen = true;
      await reader.query("SELECT id FROM saas_assistants WHERE tenant_id=$1 AND id=$2 FOR SHARE",[tenantId,assistantId]);
      await reader.query("SELECT id FROM saas_knowledge_sources WHERE tenant_id=$1 AND id=$2 FOR SHARE",[tenantId,sourceId]);
      await reader.query(
        "SELECT tw.workspace_id FROM saas_tenant_workspaces tw INNER JOIN saas_knowledge_documents d ON d.tenant_id=tw.tenant_id AND d.workspace_id=tw.workspace_id WHERE d.tenant_id=$1 AND d.source_id=ANY($2::uuid[]) AND tw.mapping_state='approved' FOR SHARE OF tw",
        [tenantId,[sourceId]]
      );
      const pidResult = await writer.query("SELECT pg_backend_pid() AS pid");
      updatePromise = writer.query("UPDATE saas_knowledge_sources SET status='disabled',version=version+1 WHERE tenant_id=$1 AND id=$2",[tenantId,sourceId]);

      let blocked = false;
      for (let attempt=0; attempt<40; attempt++) {
        const activity = await reader.query("SELECT wait_event_type FROM pg_stat_activity WHERE pid=$1",[pidResult.rows[0].pid]);
        if (activity.rows[0]?.wait_event_type === "Lock") { blocked = true; break; }
        await new Promise(resolve => setTimeout(resolve,25));
      }
      expect(blocked).toBe(true);
      await reader.query("COMMIT");
      readerOpen = false;
      await updatePromise;
      updatePromise = null;
      const changed = await pool.query("SELECT status FROM saas_knowledge_sources WHERE tenant_id=$1 AND id=$2",[tenantId,sourceId]);
      expect(changed.rows[0].status).toBe("disabled");
    } finally {
      if (readerOpen) await reader.query("ROLLBACK").catch(() => undefined);
      if (updatePromise) await updatePromise.catch(() => undefined);
      reader.release();
      writer.release();
    }
  });

});
