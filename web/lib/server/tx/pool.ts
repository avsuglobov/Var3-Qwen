import { Pool } from "pg";
import type { CommandSpec, TxClient, TxPool } from "./tm";
import { executeCommand } from "./tm";
import { assertTransactionContext, resolveTransactionContextFromRequest, workerTransactionContextFromTrustedGrant, type TrustedWorkerGrant } from "./context";

let txPool: Pool | null = null;

/**
 * The legacy W-3 store and TC runtime intentionally use separate PostgreSQL
 * pools/roles. W-3 resolves the authenticated session and membership first;
 * TC commands run through a dedicated least-privilege aiws_app LOGIN pool.
 * No migration or credential provisioning is performed by this module.
 */
function getDedicatedTransactionPool(): Pool {
  const connectionString = process.env.AIWS_TXCORE_DATABASE_URL;
  if (!connectionString) {
    throw new Error("AIWS_TXCORE_DATABASE_URL is required for the dedicated Transaction Core pool");
  }
  if (!txPool) {
    txPool = new Pool({
      connectionString,
      max: 8,
      connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 30000,
      application_name: "aiws-txcore-runtime"
    });
    txPool.on("error", (error) => {
      // Do not log DSNs, query parameters, or database payloads.
      console.error("[txcore:pool] idle client error", (error as { code?: string }).code ?? "unknown");
    });
  }
  return txPool;
}

/**
 * Use the dedicated app_login pool. Runtime remains disabled until the owner
 * configures the app role DSN and enables the explicit runtime gate.
 */
export async function getTransactionPool(): Promise<TxPool> {
  if (process.env.AIWS_TXCORE_RUNTIME_ENABLED !== "true") {
    throw new Error("Transaction Core runtime is disabled (fail-closed)");
  }

  const pool = getDedicatedTransactionPool();
  const client = await pool.connect();
  try {
    const result = await client.query(
      "SELECT to_regprocedure('app.fn_actor_establish(text,text,timestamptz,uuid,uuid,uuid,text,text)') AS establish_fn, " +
      "to_regprocedure('app.fn_actor_session_clear()') AS clear_fn, " +
      "to_regclass('app.operations') AS operations_table, " +
      "to_regclass('app.operation_receipts') AS receipts_table, " +
      "to_regclass('app.audit_events') AS audit_table, " +
      "to_regclass('app.transactional_outbox') AS outbox_table, " +
      "to_regclass('app.worker_principals') AS worker_principals_table, " +
      "to_regclass('app.worker_source_cursors') AS worker_cursor_table, " +
      "to_regclass('app.contacts_telegram_chat_id_uk') AS telegram_contact_index, " +
      "NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='app' AND p.proname='fn_worker_principal_create' AND has_function_privilege(session_user,p.oid,'EXECUTE')) AS no_worker_provisioning, " +
      "NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='app' AND p.proname='fn_worker_principal_revoke' AND has_function_privilege(session_user,p.oid,'EXECUTE')) AS no_worker_revocation, " +
      "to_regprocedure('app.fn_worker_assert_active(uuid,uuid,uuid)') AS worker_assert_fn, " +
      "to_regprocedure('app.fn_worker_poll_scope_allows(uuid,uuid)') AS worker_poll_scope_fn, " +
      "to_regprocedure('app.fn_session_actor_type()') AS actor_type_fn, " +
      "session_user AS session_user, " +
      "EXISTS (SELECT 1 FROM pg_roles r WHERE r.rolname = session_user AND NOT r.rolsuper AND NOT r.rolbypassrls) AS safe_login, " +
      "pg_has_role(session_user, 'aiws_app', 'member') AS is_app_member, " +
      "NOT pg_has_role(session_user, 'aiws_migrator', 'member') AS not_migrator, " +
      "NOT has_table_privilege(session_user, 'app.actor_context_keys', 'SELECT') AS no_key_read, " +
      "NOT has_table_privilege(session_user, 'app.worker_principals', 'SELECT') AS no_worker_principal_read, " +
      "EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='app' AND tablename='tenant_control' AND policyname='tenant_control_read' AND 'aiws_app'=ANY(roles) AND cmd='SELECT') AS tenant_fence_policy, " +
      "EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='app' AND tablename='workspace_control' AND policyname='workspace_control_read' AND 'aiws_app'=ANY(roles) AND cmd='SELECT') AS workspace_fence_policy, " +
      "(SELECT count(*) = 3 FROM pg_policies WHERE schemaname='app' AND tablename='leads' AND policyname IN ('worker_workspace_select','worker_workspace_insert','worker_workspace_update') AND 'aiws_app'=ANY(roles)) AS worker_leads_policy, " +
      "(SELECT count(*) = 3 FROM pg_policies WHERE schemaname='app' AND tablename='transactional_inbox' AND policyname IN ('worker_workspace_select','worker_workspace_insert','worker_workspace_update') AND 'aiws_app'=ANY(roles)) AS worker_inbox_policy, " +
      "(SELECT count(*) = 3 FROM pg_policies WHERE schemaname='app' AND tablename='worker_source_cursors' AND policyname IN ('worker_source_cursor_select','worker_source_cursor_insert','worker_source_cursor_update') AND 'aiws_app'=ANY(roles)) AS worker_cursor_policy, " +
      "(SELECT count(*) = 27 FROM pg_policies WHERE schemaname='app' AND policyname IN ('worker_workspace_select','worker_workspace_insert','worker_workspace_update') AND 'aiws_app'=ANY(roles) AND tablename = ANY(ARRAY['operations','operation_receipts','transactional_inbox','transactional_outbox','audit_events','contacts','leads','conversations','messages','email_messages','channel_messages'])) AS worker_policy_set, " +
      "EXISTS (SELECT 1 FROM pg_class c WHERE c.oid=to_regclass('app.operations') AND c.relrowsecurity AND c.relforcerowsecurity) AS operations_rls, " +
      "EXISTS (SELECT 1 FROM pg_class c WHERE c.oid=to_regclass('app.operation_receipts') AND c.relrowsecurity AND c.relforcerowsecurity) AS receipts_rls, " +
      "EXISTS (SELECT 1 FROM pg_class c WHERE c.oid=to_regclass('app.audit_events') AND c.relrowsecurity AND c.relforcerowsecurity) AS audit_rls, " +
      "EXISTS (SELECT 1 FROM pg_class c WHERE c.oid=to_regclass('app.transactional_outbox') AND c.relrowsecurity AND c.relforcerowsecurity) AS outbox_rls, " +
      "EXISTS (SELECT 1 FROM pg_class c WHERE c.oid=to_regclass('app.tenant_control') AND c.relrowsecurity AND c.relforcerowsecurity) AS tenant_control_rls, " +
      "EXISTS (SELECT 1 FROM pg_class c WHERE c.oid=to_regclass('app.workspace_control') AND c.relrowsecurity AND c.relforcerowsecurity) AS workspace_control_rls"
    );
    const row = result.rows[0] ?? {};
    const missingSchemaSignals = Object.entries(row)
      .filter(([,value]) => value === null || value === undefined)
      .map(([name]) => name);
    if (missingSchemaSignals.length) {
      throw new Error("Transaction Core schema is incomplete (" + missingSchemaSignals.join(", ") + "); runtime remains unavailable");
    }
    if (row.safe_login !== true || row.is_app_member !== true || row.not_migrator !== true || row.no_key_read !== true || row.no_worker_principal_read !== true || !row.worker_principals_table || !row.worker_cursor_table || !row.telegram_contact_index || row.no_worker_provisioning !== true || row.no_worker_revocation !== true || !row.worker_assert_fn || !row.worker_poll_scope_fn || !row.actor_type_fn || row.worker_policy_set !== true || row.worker_leads_policy !== true || row.worker_inbox_policy !== true || row.worker_cursor_policy !== true || row.tenant_fence_policy !== true || row.workspace_fence_policy !== true || row.operations_rls !== true || row.receipts_rls !== true || row.audit_rls !== true || row.outbox_rls !== true || row.tenant_control_rls !== true || row.workspace_control_rls !== true || row.session_user === "postgres") {
      throw new Error("Transaction Core pool must use a non-privileged LOGIN member of aiws_app; runtime remains unavailable");
    }
  } finally {
    client.release();
  }

  return {
    connect: async (): Promise<TxClient> => {
      const client = await pool.connect();
      return {
        query: async (sql, values) => {
          const result = await client.query(sql, values as never[]);
          return { rows: result.rows as Record<string, unknown>[], rowCount: result.rowCount };
        },
        release: (error?: Error) => client.release(error)
      };
    }
  };
}

/** Resolve identity from W-3.1 first, then execute via the dedicated TC app pool. */
export async function executeServerCommand<P, R>(
  req: Request,
  spec: Omit<CommandSpec<P, R>, "context">
) {
  const context = await resolveTransactionContextFromRequest(req);
  assertTransactionContext(context);
  return executeCommand(await getTransactionPool(), { ...spec, context });
}

/** Execute a background command using a server-held provisioned grant (never a Request). */
export async function executeWorkerCommand<P, R>(
  grant: TrustedWorkerGrant,
  spec: Omit<CommandSpec<P, R>, "context">
) {
  const context = workerTransactionContextFromTrustedGrant(grant);
  return executeCommand(await getTransactionPool(), { ...spec, context });
}

/** Process shutdown hook; does not execute any database operation. */
export async function closeTransactionPool(): Promise<void> {
  const current = txPool;
  txPool = null;
  if (current) await current.end();
}
